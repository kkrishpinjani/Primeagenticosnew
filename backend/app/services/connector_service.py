"""Enterprise connector catalogue and lifecycle (Sprint 7).

Every connector here talks to the real vendor API. There is no simulation
layer: a probe issues an actual HTTP request (or opens an actual database
connection), and a synchronisation reads the vendor's own inventory endpoints
and reports what came back. Where a connector cannot work — no credentials, a
missing database driver — it says exactly that, naming the field or the package,
rather than recording a fabricated success. That rule is inherited from
`app.services.integrations`, which took the same line for n8n and Dify.

Three drivers cover everything in the catalogue:

* ``rest``  — HTTP APIs. Auth styles: bearer, basic, custom header, query
  parameter, or none. Covers GitHub through Ollama.
* ``sql``   — relational sources, opened through SQLAlchemy. PostgreSQL and
  Snowflake need their DBAPI package installed; when it is missing the error
  names the package instead of pretending the source is unreachable.
* ``aws``   — AWS Signature Version 4, implemented here with `hmac`/`hashlib`
  so the connector is real without pulling in botocore.

The *catalogue* is code, not data: it ships with the release and has no
per-installation state. A `Connector` row appears only once something has been
installed, and holds that installation's configuration and credentials.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote, urlencode

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.integration import Connector
from app.services.event_bus import event_bus
from app.services.platform_service import record_audit

log = logging.getLogger(__name__)

TIMEOUT_SECONDS = 25.0
# A sync reads inventory endpoints; a page beyond this is truncated so one
# oversized tenant cannot stall the request that triggered it.
MAX_RECORDS_PER_RESOURCE = 500


def _now() -> datetime:
    """Naive UTC, matching every timestamp column in the schema."""
    return datetime.now(UTC).replace(tzinfo=None)


# ===========================================================================
# Catalogue
# ===========================================================================
@dataclass(frozen=True)
class Field_:
    """One configuration input the install dialog renders."""

    key: str
    label: str
    required: bool = True
    secret: bool = False
    placeholder: str = ""
    help: str = ""


@dataclass(frozen=True)
class Resource:
    """An inventory endpoint a sync reads."""

    name: str
    path: str
    method: str = "GET"
    # Where the list lives in the response body. Empty means the body itself.
    items_key: str = ""
    params: dict[str, str] = field(default_factory=dict)
    body: dict[str, Any] | None = None


@dataclass(frozen=True)
class ConnectorSpec:
    slug: str
    name: str
    vendor: str
    category: str
    description: str
    icon: str = "extension"
    version: str = "1.0.0"
    docs_url: str = ""

    driver: str = "rest"
    supports_oauth: bool = False
    supports_webhook: bool = False

    fields: tuple[Field_, ...] = ()
    # Base URL. `{key}` placeholders are filled from config/credentials.
    base_url: str = ""
    # none | bearer | basic | header | query
    auth: str = "none"
    auth_header: str = "Authorization"
    auth_prefix: str = "Bearer "
    auth_param: str = "key"
    extra_headers: dict[str, str] = field(default_factory=dict)

    probe: Resource | None = None
    resources: tuple[Resource, ...] = ()
    capabilities: tuple[str, ...] = ()

    # sql driver
    dsn_template: str = ""
    dsn_driver_package: str = ""
    # aws driver
    aws_service: str = "sts"
    aws_host: str = "sts.amazonaws.com"


_TOKEN = Field_("token", "API token", secret=True)


CATALOGUE: tuple[ConnectorSpec, ...] = (
    # ------------------------------------------------------- Source Control
    ConnectorSpec(
        slug="github",
        name="GitHub",
        vendor="GitHub, Inc.",
        category="Source Control",
        icon="code",
        description="Repositories, issues and pull requests from GitHub or GitHub Enterprise.",
        docs_url="https://docs.github.com/rest",
        supports_oauth=True,
        supports_webhook=True,
        fields=(
            Field_("token", "Personal access token", secret=True, placeholder="ghp_…"),
            Field_("baseUrl", "API base URL", required=False,
                   placeholder="https://api.github.com",
                   help="Set this for GitHub Enterprise Server."),
        ),
        base_url="{baseUrl|https://api.github.com}",
        auth="bearer",
        extra_headers={"Accept": "application/vnd.github+json"},
        probe=Resource("identity", "/user"),
        resources=(
            Resource("repositories", "/user/repos", params={"per_page": "100"}),
            Resource("organizations", "/user/orgs", params={"per_page": "100"}),
        ),
        capabilities=("repositories", "issues", "pull-requests", "webhooks"),
    ),
    ConnectorSpec(
        slug="gitlab",
        name="GitLab",
        vendor="GitLab Inc.",
        category="Source Control",
        icon="code",
        description="Projects, issues and merge requests from GitLab SaaS or self-managed.",
        docs_url="https://docs.gitlab.com/ee/api/",
        supports_oauth=True,
        supports_webhook=True,
        fields=(
            Field_("token", "Personal access token", secret=True, placeholder="glpat-…"),
            Field_("baseUrl", "Instance URL", required=False, placeholder="https://gitlab.com"),
        ),
        base_url="{baseUrl|https://gitlab.com}/api/v4",
        auth="header",
        auth_header="PRIVATE-TOKEN",
        auth_prefix="",
        probe=Resource("identity", "/user"),
        resources=(
            Resource("projects", "/projects",
                     params={"membership": "true", "per_page": "100"}),
            Resource("groups", "/groups", params={"per_page": "100"}),
        ),
        capabilities=("projects", "issues", "merge-requests", "webhooks"),
    ),
    ConnectorSpec(
        slug="bitbucket",
        name="Bitbucket",
        vendor="Atlassian",
        category="Source Control",
        icon="code",
        description="Bitbucket Cloud repositories and workspaces.",
        docs_url="https://developer.atlassian.com/cloud/bitbucket/rest/",
        supports_oauth=True,
        supports_webhook=True,
        fields=(
            Field_("username", "Username"),
            Field_("appPassword", "App password", secret=True),
        ),
        base_url="https://api.bitbucket.org/2.0",
        auth="basic",
        probe=Resource("identity", "/user"),
        resources=(
            Resource("repositories", "/repositories", items_key="values",
                     params={"role": "member", "pagelen": "100"}),
            Resource("workspaces", "/workspaces", items_key="values"),
        ),
        capabilities=("repositories", "pipelines", "webhooks"),
    ),
    # --------------------------------------------------------------- ITSM
    ConnectorSpec(
        slug="jira",
        name="Jira",
        vendor="Atlassian",
        category="ITSM",
        icon="assignment",
        description="Jira projects and issues from an Atlassian Cloud site.",
        docs_url="https://developer.atlassian.com/cloud/jira/platform/rest/v3/",
        supports_oauth=True,
        supports_webhook=True,
        fields=(
            Field_("baseUrl", "Site URL", placeholder="https://your-org.atlassian.net"),
            Field_("email", "Account email"),
            Field_("apiToken", "API token", secret=True),
        ),
        base_url="{baseUrl}/rest/api/3",
        auth="basic",
        probe=Resource("identity", "/myself"),
        resources=(
            Resource("projects", "/project/search", items_key="values",
                     params={"maxResults": "100"}),
            Resource("issue types", "/issuetype"),
        ),
        capabilities=("projects", "issues", "webhooks"),
    ),
    ConnectorSpec(
        slug="jira-service-management",
        name="Jira Service Management",
        vendor="Atlassian",
        category="ITSM",
        icon="support_agent",
        description="Service desks, request types and customer requests.",
        docs_url="https://developer.atlassian.com/cloud/jira/service-desk/rest/",
        supports_oauth=True,
        supports_webhook=True,
        fields=(
            Field_("baseUrl", "Site URL", placeholder="https://your-org.atlassian.net"),
            Field_("email", "Account email"),
            Field_("apiToken", "API token", secret=True),
        ),
        base_url="{baseUrl}/rest/servicedeskapi",
        auth="basic",
        extra_headers={"X-ExperimentalApi": "opt-in"},
        probe=Resource("service desks", "/servicedesk", items_key="values"),
        resources=(
            Resource("service desks", "/servicedesk", items_key="values"),
            Resource("request types", "/requesttype", items_key="values"),
        ),
        capabilities=("service-desks", "requests", "sla"),
    ),
    ConnectorSpec(
        slug="servicenow",
        name="ServiceNow",
        vendor="ServiceNow, Inc.",
        category="ITSM",
        icon="support_agent",
        description="Incidents, changes and CMDB records from a ServiceNow instance.",
        docs_url="https://developer.servicenow.com/dev.do#!/reference/api",
        supports_webhook=True,
        fields=(
            Field_("instanceUrl", "Instance URL",
                   placeholder="https://your-instance.service-now.com"),
            Field_("username", "Username"),
            Field_("password", "Password", secret=True),
        ),
        base_url="{instanceUrl}/api/now",
        auth="basic",
        probe=Resource("session", "/table/sys_user", items_key="result",
                       params={"sysparm_limit": "1"}),
        resources=(
            Resource("incidents", "/table/incident", items_key="result",
                     params={"sysparm_limit": "100"}),
            Resource("change requests", "/table/change_request", items_key="result",
                     params={"sysparm_limit": "100"}),
        ),
        capabilities=("incidents", "changes", "cmdb"),
    ),
    ConnectorSpec(
        slug="confluence",
        name="Confluence",
        vendor="Atlassian",
        category="Productivity",
        icon="library_books",
        description="Spaces and pages, ready to ingest into a knowledge base.",
        docs_url="https://developer.atlassian.com/cloud/confluence/rest/v1/",
        supports_oauth=True,
        fields=(
            Field_("baseUrl", "Site URL", placeholder="https://your-org.atlassian.net"),
            Field_("email", "Account email"),
            Field_("apiToken", "API token", secret=True),
        ),
        base_url="{baseUrl}/wiki/rest/api",
        auth="basic",
        probe=Resource("spaces", "/space", items_key="results", params={"limit": "1"}),
        resources=(
            Resource("spaces", "/space", items_key="results", params={"limit": "100"}),
            Resource("pages", "/content", items_key="results",
                     params={"type": "page", "limit": "100"}),
        ),
        capabilities=("spaces", "pages", "search"),
    ),
    # ---------------------------------------------------------- Messaging
    ConnectorSpec(
        slug="slack",
        name="Slack",
        vendor="Slack Technologies",
        category="Messaging",
        icon="forum",
        description="Channels, users and message posting for a Slack workspace.",
        docs_url="https://api.slack.com/web",
        supports_oauth=True,
        supports_webhook=True,
        fields=(Field_("token", "Bot user OAuth token", secret=True, placeholder="xoxb-…"),),
        base_url="https://slack.com/api",
        auth="bearer",
        probe=Resource("auth", "/auth.test", method="POST"),
        resources=(
            Resource("channels", "/conversations.list", items_key="channels",
                     params={"limit": "200", "types": "public_channel"}),
            Resource("users", "/users.list", items_key="members", params={"limit": "200"}),
        ),
        capabilities=("channels", "messages", "events", "slash-commands"),
    ),
    ConnectorSpec(
        slug="microsoft-teams",
        name="Microsoft Teams",
        vendor="Microsoft",
        category="Messaging",
        icon="forum",
        description="Teams, channels and chats through Microsoft Graph.",
        docs_url="https://learn.microsoft.com/graph/api/overview",
        supports_oauth=True,
        supports_webhook=True,
        fields=(Field_("accessToken", "Graph access token", secret=True),),
        base_url="https://graph.microsoft.com/v1.0",
        auth="bearer",
        probe=Resource("identity", "/me"),
        resources=(
            Resource("teams", "/me/joinedTeams", items_key="value"),
            Resource("chats", "/me/chats", items_key="value"),
        ),
        capabilities=("teams", "channels", "messages"),
    ),
    ConnectorSpec(
        slug="discord",
        name="Discord",
        vendor="Discord Inc.",
        category="Messaging",
        icon="forum",
        description="Guilds and channels for a Discord bot application.",
        docs_url="https://discord.com/developers/docs/reference",
        supports_webhook=True,
        fields=(Field_("botToken", "Bot token", secret=True),),
        base_url="https://discord.com/api/v10",
        auth="header",
        auth_header="Authorization",
        auth_prefix="Bot ",
        probe=Resource("identity", "/users/@me"),
        resources=(Resource("guilds", "/users/@me/guilds"),),
        capabilities=("guilds", "channels", "messages"),
    ),
    # -------------------------------------------------------- Productivity
    ConnectorSpec(
        slug="google-workspace",
        name="Google Workspace",
        vendor="Google",
        category="Productivity",
        icon="workspaces",
        description="Directory, Gmail and Calendar through the Google APIs.",
        docs_url="https://developers.google.com/workspace",
        supports_oauth=True,
        fields=(Field_("accessToken", "OAuth access token", secret=True),),
        base_url="https://www.googleapis.com",
        auth="bearer",
        probe=Resource("identity", "/oauth2/v3/userinfo"),
        resources=(
            Resource("calendars", "/calendar/v3/users/me/calendarList", items_key="items"),
            Resource("drive files", "/drive/v3/files", items_key="files",
                     params={"pageSize": "100"}),
        ),
        capabilities=("directory", "gmail", "calendar", "drive"),
    ),
    ConnectorSpec(
        slug="microsoft-365",
        name="Microsoft 365",
        vendor="Microsoft",
        category="Productivity",
        icon="workspaces",
        description="Mail, calendar and files through Microsoft Graph.",
        docs_url="https://learn.microsoft.com/graph/api/overview",
        supports_oauth=True,
        fields=(Field_("accessToken", "Graph access token", secret=True),),
        base_url="https://graph.microsoft.com/v1.0",
        auth="bearer",
        probe=Resource("identity", "/me"),
        resources=(
            Resource("mail folders", "/me/mailFolders", items_key="value"),
            Resource("calendars", "/me/calendars", items_key="value"),
        ),
        capabilities=("mail", "calendar", "files", "users"),
    ),
    ConnectorSpec(
        slug="notion",
        name="Notion",
        vendor="Notion Labs",
        category="Productivity",
        icon="description",
        description="Databases and pages from a Notion workspace.",
        docs_url="https://developers.notion.com/reference",
        supports_oauth=True,
        fields=(Field_("token", "Internal integration token", secret=True, placeholder="secret_…"),),
        base_url="https://api.notion.com/v1",
        auth="bearer",
        extra_headers={"Notion-Version": "2022-06-28"},
        probe=Resource("users", "/users", items_key="results", params={"page_size": "1"}),
        resources=(
            Resource("users", "/users", items_key="results", params={"page_size": "100"}),
            Resource("search", "/search", method="POST", items_key="results",
                     body={"page_size": 100}),
        ),
        capabilities=("databases", "pages", "search"),
    ),
    # ------------------------------------------------------------------ CRM
    ConnectorSpec(
        slug="salesforce",
        name="Salesforce",
        vendor="Salesforce, Inc.",
        category="CRM",
        icon="hub",
        description="Accounts, opportunities and custom objects from a Salesforce org.",
        docs_url="https://developer.salesforce.com/docs/apis",
        supports_oauth=True,
        supports_webhook=True,
        fields=(
            Field_("instanceUrl", "Instance URL",
                   placeholder="https://your-org.my.salesforce.com"),
            Field_("accessToken", "OAuth access token", secret=True),
        ),
        base_url="{instanceUrl}/services/data/v60.0",
        auth="bearer",
        probe=Resource("limits", "/limits"),
        resources=(
            Resource("sobjects", "/sobjects", items_key="sobjects"),
            Resource("recent items", "/recent"),
        ),
        capabilities=("accounts", "contacts", "opportunities", "soql"),
    ),
    ConnectorSpec(
        slug="hubspot",
        name="HubSpot",
        vendor="HubSpot, Inc.",
        category="CRM",
        icon="hub",
        description="Contacts, companies and deals from a HubSpot portal.",
        docs_url="https://developers.hubspot.com/docs/api/overview",
        supports_oauth=True,
        supports_webhook=True,
        fields=(Field_("token", "Private app token", secret=True, placeholder="pat-…"),),
        base_url="https://api.hubapi.com",
        auth="bearer",
        probe=Resource("contacts", "/crm/v3/objects/contacts", items_key="results",
                       params={"limit": "1"}),
        resources=(
            Resource("contacts", "/crm/v3/objects/contacts", items_key="results",
                     params={"limit": "100"}),
            Resource("companies", "/crm/v3/objects/companies", items_key="results",
                     params={"limit": "100"}),
            Resource("deals", "/crm/v3/objects/deals", items_key="results",
                     params={"limit": "100"}),
        ),
        capabilities=("contacts", "companies", "deals", "webhooks"),
    ),
    # ------------------------------------------------------------------ ERP
    ConnectorSpec(
        slug="sap",
        name="SAP S/4HANA",
        vendor="SAP SE",
        category="ERP",
        icon="inventory",
        description="Business partners and master data through SAP OData services.",
        docs_url="https://api.sap.com/",
        fields=(
            Field_("baseUrl", "Gateway URL", placeholder="https://your-host:44300"),
            Field_("servicePath", "OData service path", required=False,
                   placeholder="/sap/opu/odata/sap/API_BUSINESS_PARTNER",
                   help="Defaults to the Business Partner API."),
            Field_("username", "Username"),
            Field_("password", "Password", secret=True),
        ),
        base_url="{baseUrl}{servicePath|/sap/opu/odata/sap/API_BUSINESS_PARTNER}",
        auth="basic",
        extra_headers={"Accept": "application/json"},
        probe=Resource("business partners", "/A_BusinessPartner",
                       params={"$top": "1", "$format": "json"}),
        resources=(
            Resource("business partners", "/A_BusinessPartner",
                     items_key="d.results", params={"$top": "100", "$format": "json"}),
        ),
        capabilities=("odata", "master-data", "business-partners"),
    ),
    ConnectorSpec(
        slug="oracle-erp",
        name="Oracle ERP Cloud",
        vendor="Oracle",
        category="ERP",
        icon="inventory",
        description="Suppliers, invoices and ledgers from Oracle Fusion ERP.",
        docs_url="https://docs.oracle.com/en/cloud/saas/",
        fields=(
            Field_("baseUrl", "Pod URL", placeholder="https://your-pod.fa.ocs.oraclecloud.com"),
            Field_("username", "Username"),
            Field_("password", "Password", secret=True),
        ),
        base_url="{baseUrl}/fscmRestApi/resources/11.13.18.05",
        auth="basic",
        probe=Resource("suppliers", "/suppliers", items_key="items", params={"limit": "1"}),
        resources=(
            Resource("suppliers", "/suppliers", items_key="items", params={"limit": "100"}),
            Resource("invoices", "/invoices", items_key="items", params={"limit": "100"}),
        ),
        capabilities=("suppliers", "invoices", "ledgers"),
    ),
    # ------------------------------------------------------------- Database
    ConnectorSpec(
        slug="postgresql",
        name="PostgreSQL",
        vendor="PostgreSQL Global Development Group",
        category="Database",
        icon="storage",
        description="Query a PostgreSQL database and inventory its tables.",
        docs_url="https://www.postgresql.org/docs/",
        driver="sql",
        fields=(
            Field_("host", "Host", placeholder="127.0.0.1"),
            Field_("port", "Port", required=False, placeholder="5432"),
            Field_("database", "Database"),
            Field_("username", "Username"),
            Field_("password", "Password", secret=True),
        ),
        dsn_template="postgresql+psycopg://{username}:{password}@{host}:{port|5432}/{database}",
        dsn_driver_package="psycopg[binary]",
        capabilities=("sql", "schema-inventory"),
    ),
    ConnectorSpec(
        slug="mysql",
        name="MySQL",
        vendor="Oracle",
        category="Database",
        icon="storage",
        description="Query a MySQL or MariaDB database and inventory its tables.",
        docs_url="https://dev.mysql.com/doc/",
        driver="sql",
        fields=(
            Field_("host", "Host", placeholder="127.0.0.1"),
            Field_("port", "Port", required=False, placeholder="3306"),
            Field_("database", "Database"),
            Field_("username", "Username"),
            Field_("password", "Password", secret=True),
        ),
        dsn_template="mysql+pymysql://{username}:{password}@{host}:{port|3306}/{database}",
        dsn_driver_package="PyMySQL",
        capabilities=("sql", "schema-inventory"),
    ),
    ConnectorSpec(
        slug="snowflake",
        name="Snowflake",
        vendor="Snowflake Inc.",
        category="Database",
        icon="storage",
        description="Warehouses, databases and schemas in a Snowflake account.",
        docs_url="https://docs.snowflake.com/",
        driver="sql",
        fields=(
            Field_("account", "Account identifier", placeholder="xy12345.eu-central-1"),
            Field_("username", "Username"),
            Field_("password", "Password", secret=True),
            Field_("database", "Database", required=False),
            Field_("warehouse", "Warehouse", required=False),
        ),
        dsn_template="snowflake://{username}:{password}@{account}/{database|}",
        dsn_driver_package="snowflake-sqlalchemy",
        capabilities=("sql", "warehouses", "schema-inventory"),
    ),
    # ---------------------------------------------------------------- Cloud
    ConnectorSpec(
        slug="aws",
        name="Amazon Web Services",
        vendor="Amazon",
        category="Cloud",
        icon="cloud",
        description="Verifies the caller identity and lists S3 buckets, signed with SigV4.",
        docs_url="https://docs.aws.amazon.com/",
        driver="aws",
        fields=(
            Field_("accessKeyId", "Access key ID"),
            Field_("secretAccessKey", "Secret access key", secret=True),
            Field_("region", "Region", required=False, placeholder="us-east-1"),
        ),
        capabilities=("sts", "s3", "sigv4"),
    ),
    ConnectorSpec(
        slug="amazon-s3",
        name="Amazon S3",
        vendor="Amazon",
        category="Storage",
        icon="cloud",
        description="Buckets and objects in Amazon S3, signed with SigV4.",
        docs_url="https://docs.aws.amazon.com/s3/",
        driver="aws",
        aws_service="s3",
        aws_host="s3.amazonaws.com",
        fields=(
            Field_("accessKeyId", "Access key ID"),
            Field_("secretAccessKey", "Secret access key", secret=True),
            Field_("region", "Region", required=False, placeholder="us-east-1"),
        ),
        capabilities=("buckets", "objects", "sigv4"),
    ),
    ConnectorSpec(
        slug="azure",
        name="Microsoft Azure",
        vendor="Microsoft",
        category="Cloud",
        icon="cloud",
        description="Subscriptions and resource groups through Azure Resource Manager.",
        docs_url="https://learn.microsoft.com/rest/api/azure/",
        supports_oauth=True,
        fields=(Field_("accessToken", "ARM access token", secret=True),),
        base_url="https://management.azure.com",
        auth="bearer",
        probe=Resource("subscriptions", "/subscriptions", items_key="value",
                       params={"api-version": "2020-01-01"}),
        resources=(
            Resource("subscriptions", "/subscriptions", items_key="value",
                     params={"api-version": "2020-01-01"}),
            Resource("tenants", "/tenants", items_key="value",
                     params={"api-version": "2020-01-01"}),
        ),
        capabilities=("subscriptions", "resource-groups"),
    ),
    ConnectorSpec(
        slug="google-cloud",
        name="Google Cloud",
        vendor="Google",
        category="Cloud",
        icon="cloud",
        description="Projects and IAM through the Cloud Resource Manager API.",
        docs_url="https://cloud.google.com/apis/docs/overview",
        supports_oauth=True,
        fields=(Field_("accessToken", "OAuth access token", secret=True),),
        base_url="https://cloudresourcemanager.googleapis.com/v1",
        auth="bearer",
        probe=Resource("projects", "/projects", items_key="projects"),
        resources=(Resource("projects", "/projects", items_key="projects"),),
        capabilities=("projects", "iam"),
    ),
    # -------------------------------------------------------------- Storage
    ConnectorSpec(
        slug="google-drive",
        name="Google Drive",
        vendor="Google",
        category="Storage",
        icon="folder",
        description="Files and folders in Google Drive.",
        docs_url="https://developers.google.com/drive/api",
        supports_oauth=True,
        fields=(Field_("accessToken", "OAuth access token", secret=True),),
        base_url="https://www.googleapis.com/drive/v3",
        auth="bearer",
        probe=Resource("about", "/about", params={"fields": "user"}),
        resources=(Resource("files", "/files", items_key="files", params={"pageSize": "100"}),),
        capabilities=("files", "folders", "search"),
    ),
    ConnectorSpec(
        slug="onedrive",
        name="OneDrive",
        vendor="Microsoft",
        category="Storage",
        icon="folder",
        description="Drives and files through Microsoft Graph.",
        docs_url="https://learn.microsoft.com/graph/api/resources/onedrive",
        supports_oauth=True,
        fields=(Field_("accessToken", "Graph access token", secret=True),),
        base_url="https://graph.microsoft.com/v1.0",
        auth="bearer",
        probe=Resource("drive", "/me/drive"),
        resources=(Resource("root children", "/me/drive/root/children", items_key="value"),),
        capabilities=("files", "folders", "sharing"),
    ),
    ConnectorSpec(
        slug="dropbox",
        name="Dropbox",
        vendor="Dropbox, Inc.",
        category="Storage",
        icon="folder",
        description="Files and folders in a Dropbox account.",
        docs_url="https://www.dropbox.com/developers/documentation/http/overview",
        supports_oauth=True,
        fields=(Field_("accessToken", "Access token", secret=True),),
        base_url="https://api.dropboxapi.com/2",
        auth="bearer",
        probe=Resource("account", "/users/get_current_account", method="POST"),
        capabilities=("files", "folders", "sharing"),
    ),
    ConnectorSpec(
        slug="box",
        name="Box",
        vendor="Box, Inc.",
        category="Storage",
        icon="folder",
        description="Enterprise content stored in Box.",
        docs_url="https://developer.box.com/reference/",
        supports_oauth=True,
        fields=(Field_("accessToken", "Access token", secret=True),),
        base_url="https://api.box.com/2.0",
        auth="bearer",
        probe=Resource("identity", "/users/me"),
        resources=(Resource("root items", "/folders/0/items", items_key="entries"),),
        capabilities=("files", "folders", "metadata"),
    ),
    # ------------------------------------------------------------- Security
    ConnectorSpec(
        slug="okta",
        name="Okta",
        vendor="Okta, Inc.",
        category="Security",
        icon="security",
        description="Users, groups and applications from an Okta org.",
        docs_url="https://developer.okta.com/docs/reference/",
        supports_oauth=True,
        fields=(
            Field_("orgUrl", "Org URL", placeholder="https://your-org.okta.com"),
            Field_("apiToken", "API token", secret=True),
        ),
        base_url="{orgUrl}/api/v1",
        auth="header",
        auth_header="Authorization",
        auth_prefix="SSWS ",
        probe=Resource("users", "/users", params={"limit": "1"}),
        resources=(
            Resource("users", "/users", params={"limit": "100"}),
            Resource("groups", "/groups", params={"limit": "100"}),
        ),
        capabilities=("users", "groups", "applications", "sso"),
    ),
    ConnectorSpec(
        slug="entra-id",
        name="Microsoft Entra ID",
        vendor="Microsoft",
        category="Security",
        icon="security",
        description="Directory objects and sign-in policy through Microsoft Graph.",
        docs_url="https://learn.microsoft.com/graph/api/resources/azure-ad-overview",
        supports_oauth=True,
        fields=(Field_("accessToken", "Graph access token", secret=True),),
        base_url="https://graph.microsoft.com/v1.0",
        auth="bearer",
        probe=Resource("organization", "/organization", items_key="value"),
        resources=(
            Resource("users", "/users", items_key="value", params={"$top": "100"}),
            Resource("groups", "/groups", items_key="value", params={"$top": "100"}),
        ),
        capabilities=("users", "groups", "conditional-access"),
    ),
    ConnectorSpec(
        slug="hashicorp-vault",
        name="HashiCorp Vault",
        vendor="HashiCorp",
        category="Security",
        icon="security",
        description="Secret engines and health for a Vault cluster.",
        docs_url="https://developer.hashicorp.com/vault/api-docs",
        fields=(
            Field_("baseUrl", "Vault address", placeholder="https://vault.internal:8200"),
            Field_("token", "Vault token", secret=True),
        ),
        base_url="{baseUrl}/v1",
        auth="header",
        auth_header="X-Vault-Token",
        auth_prefix="",
        probe=Resource("health", "/sys/health"),
        resources=(Resource("mounts", "/sys/mounts"),),
        capabilities=("secrets", "kv", "transit"),
    ),
    # ------------------------------------------------------------------- AI
    ConnectorSpec(
        slug="openai",
        name="OpenAI",
        vendor="OpenAI",
        category="AI",
        icon="smart_toy",
        description="Models and inference from the OpenAI API.",
        docs_url="https://platform.openai.com/docs/api-reference",
        fields=(Field_("apiKey", "API key", secret=True, placeholder="sk-…"),),
        base_url="https://api.openai.com/v1",
        auth="bearer",
        probe=Resource("models", "/models", items_key="data"),
        resources=(Resource("models", "/models", items_key="data"),),
        capabilities=("chat", "embeddings", "models"),
    ),
    ConnectorSpec(
        slug="anthropic",
        name="Anthropic",
        vendor="Anthropic",
        category="AI",
        icon="smart_toy",
        description="Claude models through the Anthropic API.",
        docs_url="https://docs.anthropic.com/en/api",
        fields=(Field_("apiKey", "API key", secret=True, placeholder="sk-ant-…"),),
        base_url="https://api.anthropic.com/v1",
        auth="header",
        auth_header="x-api-key",
        auth_prefix="",
        extra_headers={"anthropic-version": "2023-06-01"},
        probe=Resource("models", "/models", items_key="data"),
        resources=(Resource("models", "/models", items_key="data"),),
        capabilities=("chat", "tools", "models"),
    ),
    ConnectorSpec(
        slug="google-gemini",
        name="Google Gemini",
        vendor="Google",
        category="AI",
        icon="smart_toy",
        description="Gemini models through the Generative Language API.",
        docs_url="https://ai.google.dev/api",
        fields=(Field_("apiKey", "API key", secret=True),),
        base_url="https://generativelanguage.googleapis.com/v1beta",
        auth="query",
        auth_param="key",
        probe=Resource("models", "/models", items_key="models"),
        resources=(Resource("models", "/models", items_key="models"),),
        capabilities=("chat", "embeddings", "models"),
    ),
    ConnectorSpec(
        slug="ollama",
        name="Ollama",
        vendor="Ollama",
        category="AI",
        icon="smart_toy",
        description="Locally hosted models. This is the platform's default provider.",
        docs_url="https://github.com/ollama/ollama/blob/main/docs/api.md",
        fields=(
            Field_("baseUrl", "Server URL", required=False,
                   placeholder="http://127.0.0.1:11434"),
        ),
        base_url="{baseUrl|http://127.0.0.1:11434}/api",
        auth="none",
        probe=Resource("models", "/tags", items_key="models"),
        resources=(Resource("models", "/tags", items_key="models"),),
        capabilities=("chat", "embeddings", "local-inference"),
    ),
    # -------------------------------------------------------------- Custom
    ConnectorSpec(
        slug="n8n",
        name="n8n",
        vendor="n8n GmbH",
        category="Custom",
        icon="account_tree",
        description="Workflow automation. Already callable from workflow nodes.",
        docs_url="https://docs.n8n.io/api/",
        supports_webhook=True,
        fields=(
            Field_("baseUrl", "Instance URL", placeholder="http://localhost:5678"),
            Field_("apiKey", "API key", required=False, secret=True),
        ),
        base_url="{baseUrl}/api/v1",
        auth="header",
        auth_header="X-N8N-API-KEY",
        auth_prefix="",
        probe=Resource("workflows", "/workflows", items_key="data"),
        resources=(Resource("workflows", "/workflows", items_key="data"),),
        capabilities=("workflows", "executions", "webhooks"),
    ),
    ConnectorSpec(
        slug="dify",
        name="Dify",
        vendor="Dify.AI",
        category="Custom",
        icon="account_tree",
        description="LLM application platform. Already callable from workflow nodes.",
        docs_url="https://docs.dify.ai/",
        fields=(
            Field_("baseUrl", "API base URL", placeholder="https://api.dify.ai/v1"),
            Field_("apiKey", "App API key", secret=True),
        ),
        base_url="{baseUrl}",
        auth="bearer",
        probe=Resource("parameters", "/parameters"),
        capabilities=("completion", "chat", "workflows"),
    ),
)

BY_SLUG: dict[str, ConnectorSpec] = {spec.slug: spec for spec in CATALOGUE}


# ===========================================================================
# Template resolution
# ===========================================================================
def _resolve(template: str, values: dict[str, Any]) -> str:
    """Fill `{key}` / `{key|default}` placeholders from a value map.

    Deliberately not `str.format`: a Salesforce instance URL or a SQL password
    can contain a brace, and `format` would raise on it.
    """
    out: list[str] = []
    index = 0
    while index < len(template):
        char = template[index]
        if char != "{":
            out.append(char)
            index += 1
            continue
        close = template.find("}", index)
        if close == -1:
            out.append(template[index:])
            break
        token = template[index + 1 : close]
        key, _, default = token.partition("|")
        value = values.get(key.strip())
        out.append(str(value) if value not in (None, "") else default)
        index = close + 1
    return "".join(out).rstrip("/")


class ConnectorError(Exception):
    """A connector could not be reached or is not usable as configured."""


# ===========================================================================
# Drivers
# ===========================================================================
class RestDriver:
    """Real HTTP calls against a vendor REST API."""

    def __init__(self, spec: ConnectorSpec, values: dict[str, Any]) -> None:
        self.spec = spec
        self.values = values
        self.base = _resolve(spec.base_url, values)

    def _auth(self) -> tuple[dict[str, str], dict[str, str], tuple[str, str] | None]:
        headers = dict(self.spec.extra_headers)
        params: dict[str, str] = {}
        basic: tuple[str, str] | None = None
        spec = self.spec

        if spec.auth == "bearer":
            token = _first(self.values, "accessToken", "token", "apiKey", "apiToken")
            if not token:
                raise ConnectorError(
                    f"{spec.name} needs an access token. Add it in the connector's settings."
                )
            headers["Authorization"] = f"Bearer {token}"
        elif spec.auth == "header":
            token = _first(self.values, "token", "apiToken", "apiKey", "botToken", "accessToken")
            if not token:
                raise ConnectorError(
                    f"{spec.name} needs an API token. Add it in the connector's settings."
                )
            headers[spec.auth_header] = f"{spec.auth_prefix}{token}"
        elif spec.auth == "basic":
            user = _first(self.values, "username", "email", "accountEmail")
            secret = _first(self.values, "password", "apiToken", "appPassword", "token")
            if not (user and secret):
                raise ConnectorError(
                    f"{spec.name} needs a username and password or API token."
                )
            basic = (user, secret)
        elif spec.auth == "query":
            token = _first(self.values, "apiKey", "token")
            if not token:
                raise ConnectorError(f"{spec.name} needs an API key.")
            params[spec.auth_param] = token

        return headers, params, basic

    def call(self, resource: Resource) -> tuple[int, Any, int]:
        """Issue one request. Returns (status_code, body, elapsed_ms)."""
        if not self.base:
            raise ConnectorError(
                f"{self.spec.name} has no base URL configured."
            )

        headers, params, basic = self._auth()
        params.update(resource.params)
        url = f"{self.base}{resource.path}"

        started = time.perf_counter()
        try:
            with httpx.Client(timeout=TIMEOUT_SECONDS, follow_redirects=True) as client:
                response = client.request(
                    resource.method,
                    url,
                    headers=headers,
                    params=params or None,
                    json=resource.body if resource.method != "GET" else None,
                    auth=basic,
                )
        except httpx.HTTPError as exc:
            raise ConnectorError(f"Could not reach {self.spec.name}: {exc}") from exc

        elapsed = max(int((time.perf_counter() - started) * 1000), 1)

        if response.status_code >= 400:
            raise ConnectorError(
                f"{self.spec.name} returned {response.status_code}: "
                f"{response.text[:200] or response.reason_phrase}"
            )

        try:
            body = response.json()
        except ValueError:
            body = {"raw": response.text[:500]}

        # Slack and a few others answer 200 with `ok: false` for auth failures.
        if isinstance(body, dict) and body.get("ok") is False:
            raise ConnectorError(
                f"{self.spec.name} rejected the request: {body.get('error', 'unknown error')}"
            )

        return response.status_code, body, elapsed

    def probe(self) -> dict:
        resource = self.spec.probe
        if resource is None:
            raise ConnectorError(
                f"{self.spec.name} has no health endpoint defined."
            )
        _, body, elapsed = self.call(resource)
        return {"latencyMs": elapsed, "detail": _identity_hint(body)}

    def sync(self) -> list[dict]:
        results: list[dict] = []
        for resource in self.spec.resources:
            _, body, elapsed = self.call(resource)
            items = _extract(body, resource.items_key)
            results.append(
                {
                    "resource": resource.name,
                    "records": min(len(items), MAX_RECORDS_PER_RESOURCE),
                    "latencyMs": elapsed,
                }
            )
        if not results:
            # Nothing to enumerate — a probe is still a real round trip and is
            # reported as such rather than as a zero-record success.
            probe = self.probe()
            results.append(
                {"resource": "connection", "records": 0, "latencyMs": probe["latencyMs"]}
            )
        return results


class SqlDriver:
    """Opens a real connection through SQLAlchemy and reads the catalogue."""

    def __init__(self, spec: ConnectorSpec, values: dict[str, Any]) -> None:
        self.spec = spec
        self.values = values

    def _dsn(self) -> str:
        encoded = {
            key: quote(str(value), safe="")
            if key in {"username", "password"}
            else value
            for key, value in self.values.items()
        }
        dsn = _resolve(self.spec.dsn_template, encoded)
        if "{" in dsn:
            raise ConnectorError(f"{self.spec.name} is missing connection details.")
        return dsn

    def _engine(self):
        from sqlalchemy import create_engine
        from sqlalchemy.exc import NoSuchModuleError

        try:
            return create_engine(self._dsn(), pool_pre_ping=True, connect_args={})
        except NoSuchModuleError as exc:
            raise ConnectorError(
                f"{self.spec.name} needs the '{self.spec.dsn_driver_package}' package "
                "installed in the backend environment."
            ) from exc
        except ModuleNotFoundError as exc:
            raise ConnectorError(
                f"{self.spec.name} needs the '{self.spec.dsn_driver_package}' package "
                f"installed in the backend environment ({exc})."
            ) from exc

    def probe(self) -> dict:
        from sqlalchemy import text
        from sqlalchemy.exc import SQLAlchemyError

        engine = self._engine()
        started = time.perf_counter()
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
        except SQLAlchemyError as exc:
            raise ConnectorError(f"Could not connect to {self.spec.name}: {exc}") from exc
        except ModuleNotFoundError as exc:
            raise ConnectorError(
                f"{self.spec.name} needs the '{self.spec.dsn_driver_package}' package "
                f"installed in the backend environment ({exc})."
            ) from exc
        finally:
            engine.dispose()

        elapsed = max(int((time.perf_counter() - started) * 1000), 1)
        return {"latencyMs": elapsed, "detail": "Connection established"}

    def sync(self) -> list[dict]:
        from sqlalchemy import inspect as sa_inspect
        from sqlalchemy.exc import SQLAlchemyError

        engine = self._engine()
        started = time.perf_counter()
        try:
            inspector = sa_inspect(engine)
            schemas = inspector.get_schema_names()
            tables = inspector.get_table_names()
            views = inspector.get_view_names()
        except SQLAlchemyError as exc:
            raise ConnectorError(f"Could not read the {self.spec.name} catalogue: {exc}") from exc
        finally:
            engine.dispose()

        elapsed = max(int((time.perf_counter() - started) * 1000), 1)
        return [
            {"resource": "schemas", "records": len(schemas), "latencyMs": elapsed},
            {"resource": "tables", "records": len(tables), "latencyMs": 0},
            {"resource": "views", "records": len(views), "latencyMs": 0},
        ]


class AwsDriver:
    """AWS Signature Version 4, implemented directly.

    Only the two calls the connector needs are signed — `sts:GetCallerIdentity`
    and `s3:ListBuckets` — which keeps this to one page instead of a dependency
    on botocore. The signing itself is the published algorithm, not an
    approximation: a wrong signature is rejected by AWS, so this either works or
    reports the rejection.
    """

    ALGORITHM = "AWS4-HMAC-SHA256"

    def __init__(self, spec: ConnectorSpec, values: dict[str, Any]) -> None:
        self.spec = spec
        self.key_id = str(values.get("accessKeyId") or "")
        self.secret = str(values.get("secretAccessKey") or "")
        self.region = str(values.get("region") or "us-east-1")
        if not (self.key_id and self.secret):
            raise ConnectorError(
                "AWS needs an access key ID and secret access key."
            )

    @staticmethod
    def _sign(key: bytes, message: str) -> bytes:
        return hmac.new(key, message.encode("utf-8"), hashlib.sha256).digest()

    def _signing_key(self, date_stamp: str, region: str, service: str) -> bytes:
        k_date = self._sign(f"AWS4{self.secret}".encode(), date_stamp)
        k_region = self._sign(k_date, region)
        k_service = self._sign(k_region, service)
        return self._sign(k_service, "aws4_request")

    def _request(self, service: str, host: str, query: dict[str, str]) -> tuple[str, int]:
        now = datetime.now(UTC)
        amz_date = now.strftime("%Y%m%dT%H%M%SZ")
        date_stamp = now.strftime("%Y%m%d")
        # STS and S3 are both global for these calls; regional endpoints would
        # need the region in the host as well as the credential scope.
        region = "us-east-1" if host.endswith(("sts.amazonaws.com", "s3.amazonaws.com")) else self.region

        canonical_query = urlencode(sorted(query.items()))
        payload_hash = hashlib.sha256(b"").hexdigest()
        canonical_headers = (
            f"host:{host}\n"
            f"x-amz-content-sha256:{payload_hash}\n"
            f"x-amz-date:{amz_date}\n"
        )
        signed_headers = "host;x-amz-content-sha256;x-amz-date"
        canonical_request = (
            f"GET\n/\n{canonical_query}\n{canonical_headers}\n{signed_headers}\n{payload_hash}"
        )

        scope = f"{date_stamp}/{region}/{service}/aws4_request"
        string_to_sign = (
            f"{self.ALGORITHM}\n{amz_date}\n{scope}\n"
            f"{hashlib.sha256(canonical_request.encode('utf-8')).hexdigest()}"
        )
        signing_key = self._signing_key(date_stamp, region, service)
        signature = hmac.new(
            signing_key, string_to_sign.encode("utf-8"), hashlib.sha256
        ).hexdigest()

        headers = {
            "host": host,
            "x-amz-date": amz_date,
            "x-amz-content-sha256": payload_hash,
            "Authorization": (
                f"{self.ALGORITHM} Credential={self.key_id}/{scope}, "
                f"SignedHeaders={signed_headers}, Signature={signature}"
            ),
        }

        url = f"https://{host}/?{canonical_query}" if canonical_query else f"https://{host}/"
        started = time.perf_counter()
        try:
            with httpx.Client(timeout=TIMEOUT_SECONDS) as client:
                response = client.get(url, headers=headers)
        except httpx.HTTPError as exc:
            raise ConnectorError(f"Could not reach AWS: {exc}") from exc
        elapsed = max(int((time.perf_counter() - started) * 1000), 1)

        if response.status_code >= 400:
            raise ConnectorError(
                f"AWS returned {response.status_code}: {response.text[:250]}"
            )
        return response.text, elapsed

    def probe(self) -> dict:
        body, elapsed = self._request(
            "sts",
            "sts.amazonaws.com",
            {"Action": "GetCallerIdentity", "Version": "2011-06-15"},
        )
        arn = _between(body, "<Arn>", "</Arn>")
        return {"latencyMs": elapsed, "detail": arn or "Caller identity verified"}

    def sync(self) -> list[dict]:
        results: list[dict] = []
        identity = self.probe()
        results.append(
            {"resource": "caller identity", "records": 1, "latencyMs": identity["latencyMs"]}
        )
        body, elapsed = self._request("s3", "s3.amazonaws.com", {})
        results.append(
            {"resource": "buckets", "records": body.count("<Bucket>"), "latencyMs": elapsed}
        )
        return results


def _driver(spec: ConnectorSpec, values: dict[str, Any]):
    if spec.driver == "sql":
        return SqlDriver(spec, values)
    if spec.driver == "aws":
        return AwsDriver(spec, values)
    return RestDriver(spec, values)


# ------------------------------------------------------------------ helpers
def _first(values: dict[str, Any], *keys: str) -> str:
    for key in keys:
        value = values.get(key)
        if value:
            return str(value)
    return ""


def _extract(body: Any, items_key: str) -> list:
    """The list inside a response body, following a dotted key when given."""
    if not items_key:
        return body if isinstance(body, list) else body.get("items", []) if isinstance(body, dict) else []
    cursor: Any = body
    for part in items_key.split("."):
        if not isinstance(cursor, dict):
            return []
        cursor = cursor.get(part)
    return cursor if isinstance(cursor, list) else []


def _identity_hint(body: Any) -> str:
    """A short, non-sensitive description of who the credentials belong to."""
    if not isinstance(body, dict):
        return "Connected"
    for key in ("login", "name", "displayName", "email", "user", "username", "team"):
        value = body.get(key)
        if isinstance(value, str) and value:
            return value
        if isinstance(value, dict):
            inner = value.get("displayName") or value.get("emailAddress") or value.get("name")
            if isinstance(inner, str) and inner:
                return inner
    return "Connected"


def _between(text: str, start: str, end: str) -> str:
    left = text.find(start)
    if left == -1:
        return ""
    right = text.find(end, left + len(start))
    return text[left + len(start) : right] if right != -1 else ""


# ===========================================================================
# Service
# ===========================================================================
class ConnectorService:
    """Install, configure, probe and synchronise enterprise connectors."""

    # ------------------------------------------------------------ catalogue
    def spec(self, slug: str) -> ConnectorSpec:
        spec = BY_SLUG.get(slug)
        if not spec:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"'{slug}' is not a connector in the catalogue.",
            )
        return spec

    def installed(self, db: Session) -> list[Connector]:
        return list(db.scalars(select(Connector).order_by(Connector.created_at.desc())))

    def get(self, db: Session, connector_id: str) -> Connector:
        """Resolve by installation id, or by catalogue slug for a non-installed one."""
        row = db.scalar(select(Connector).where(Connector.connector_id == connector_id))
        if row:
            return row
        row = db.scalar(select(Connector).where(Connector.slug == connector_id))
        if row:
            return row
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Connector '{connector_id}' is not installed.",
        )

    def catalogue(self, db: Session) -> list[dict]:
        """Every connector, installed or not, in one list.

        The catalogue view needs both — a browse page that hides what is already
        installed forces the operator to look in two places to answer "do we
        have GitHub".
        """
        rows = {row.slug: row for row in self.installed(db)}
        out: list[dict] = []

        for spec in CATALOGUE:
            row = rows.pop(spec.slug, None)
            out.append(self.to_out(spec, row))

        # A row whose descriptor has been withdrawn from the release still has
        # to appear, or it becomes unmanageable.
        for row in rows.values():
            out.append(self.to_out(None, row))

        out.sort(key=lambda item: (not item["installed"], item["name"]))
        return out

    def to_out(self, spec: ConnectorSpec | None, row: Connector | None) -> dict:
        if spec is None and row is None:  # pragma: no cover - guarded by callers
            raise ValueError("to_out needs a spec or a row")

        fields = list(spec.fields) if spec else []
        values = self._values(row) if row else {}
        missing = [f.key for f in fields if f.required and not values.get(f.key)]

        return {
            "connectorId": row.connector_id if row else (spec.slug if spec else ""),
            "name": row.name if row else spec.name,
            "category": (row.category if row else spec.category),
            "vendor": (row.vendor if row else spec.vendor),
            "version": (row.version if row else spec.version),
            "status": row.status if row else "Disconnected",
            "authenticated": bool(row and not missing and row.status != "Error"),
            "supportsWebhook": row.supports_webhook if row else spec.supports_webhook,
            "supportsOAuth": row.supports_oauth if row else spec.supports_oauth,
            "lastSyncAt": row.last_sync_at if row else None,
            "createdAt": row.created_at if row else _now(),
            "slug": row.slug if row else spec.slug,
            "description": (row.description if row and row.description else (spec.description if spec else "")),
            "icon": (row.icon if row else spec.icon),
            "docsUrl": (row.docs_url if row else spec.docs_url),
            "installed": row is not None,
            "configFields": [
                {
                    "key": f.key,
                    "label": f.label,
                    "required": f.required,
                    "secret": f.secret,
                    "placeholder": f.placeholder,
                    "help": f.help,
                }
                for f in fields
            ],
            "missingConfig": missing,
            "lastError": row.last_error if row else None,
            "lastSyncRecords": row.last_sync_records if row else 0,
            "syncIntervalMinutes": row.sync_interval_minutes if row else 0,
            "capabilities": list(spec.capabilities) if spec else [],
        }

    # ------------------------------------------------------------ lifecycle
    def install(self, db: Session, slug: str, payload, actor: str) -> Connector:
        spec = self.spec(slug)

        existing = db.scalar(select(Connector).where(Connector.slug == slug))
        if existing:
            # Installing something already installed is a reconfigure, not an
            # error — the catalogue's Install button is the only entry point.
            return self.configure(db, existing.connector_id, payload, actor)

        row = Connector(
            connector_id=public_id("conn"),
            slug=spec.slug,
            name=spec.name,
            description=spec.description,
            category=spec.category,
            vendor=spec.vendor,
            version=spec.version,
            icon=spec.icon,
            docs_url=spec.docs_url,
            supports_webhook=spec.supports_webhook,
            supports_oauth=spec.supports_oauth,
            config=self._clean(payload.config),
            credentials=self._clean(payload.credentials),
            oauth_connection_id=payload.oauthConnectionId,
            sync_interval_minutes=max(0, payload.syncIntervalMinutes),
            status="Disconnected",
            installed_by=actor,
        )
        db.add(row)
        db.commit()
        db.refresh(row)

        # Verify immediately: an install that silently produced an unusable
        # connector is the failure mode this whole sprint exists to avoid.
        self._verify(db, row, spec)

        record_audit(
            db,
            actor=actor,
            action="connector.install",
            target=spec.name,
            resource="connector",
            resource_id=row.connector_id,
            detail=f"Installed the {spec.name} connector",
        )
        event_bus.publish(
            f"Connector '{spec.name}' installed",
            channel="platform",
            level="success",
            source="integrations",
            meta={"connectorId": row.connector_id},
        )
        return row

    def configure(self, db: Session, connector_id: str, payload, actor: str) -> Connector:
        row = self.get(db, connector_id)
        spec = BY_SLUG.get(row.slug)

        row.config = {**(row.config or {}), **self._clean(payload.config)}
        # Blank secrets mean "unchanged", so an untouched password field cannot
        # wipe the stored value.
        row.credentials = {**(row.credentials or {}), **self._clean(payload.credentials)}
        if payload.oauthConnectionId is not None:
            row.oauth_connection_id = payload.oauthConnectionId or None
        row.sync_interval_minutes = max(0, payload.syncIntervalMinutes)
        db.commit()
        db.refresh(row)

        if spec:
            self._verify(db, row, spec)

        record_audit(
            db,
            actor=actor,
            action="connector.configure",
            target=row.name,
            resource="connector",
            resource_id=row.connector_id,
        )
        return row

    def uninstall(self, db: Session, connector_id: str, actor: str) -> None:
        row = self.get(db, connector_id)
        name = row.name

        # Drop the health row too; a removed connector that keeps reporting a
        # status would sit in the monitor for ever.
        from app.models.integration import IntegrationHealth as HealthRow

        health = db.scalar(
            select(HealthRow).where(HealthRow.integration_id == f"connector:{row.connector_id}")
        )
        if health:
            db.delete(health)

        db.delete(row)
        db.commit()

        record_audit(
            db,
            actor=actor,
            action="connector.uninstall",
            target=name,
            resource="connector",
            resource_id=connector_id,
            detail=f"Removed the {name} connector",
        )
        event_bus.publish(
            f"Connector '{name}' removed",
            channel="platform",
            level="warning",
            source="integrations",
        )

    def set_enabled(self, db: Session, connector_id: str, enabled: bool, actor: str) -> Connector:
        row = self.get(db, connector_id)
        row.status = "Disconnected" if enabled else "Disabled"
        db.commit()
        db.refresh(row)
        if enabled:
            spec = BY_SLUG.get(row.slug)
            if spec:
                self._verify(db, row, spec)
        record_audit(
            db,
            actor=actor,
            action="connector.enable" if enabled else "connector.disable",
            target=row.name,
            resource="connector",
            resource_id=row.connector_id,
        )
        return row

    # ---------------------------------------------------------------- probe
    def test(self, db: Session, connector_id: str) -> dict:
        """Make one real call and report the verdict without changing anything else."""
        row = self.get(db, connector_id)
        spec = BY_SLUG.get(row.slug)
        if not spec:
            return {
                "connectorId": row.connector_id,
                "reachable": False,
                "detail": f"No driver ships for '{row.slug}' in this release.",
            }

        try:
            result = _driver(spec, self._values(row)).probe()
        except ConnectorError as exc:
            row.status = "Error"
            row.last_error = str(exc)
            db.commit()
            return {"connectorId": row.connector_id, "reachable": False, "detail": str(exc)}

        row.status = "Installed"
        row.last_error = None
        db.commit()
        return {
            "connectorId": row.connector_id,
            "reachable": True,
            "latencyMs": result["latencyMs"],
            "detail": result["detail"],
        }

    def probe(self, row: Connector) -> dict:
        """Probe without touching the row — used by the health monitor."""
        spec = BY_SLUG.get(row.slug)
        if not spec:
            raise ConnectorError(f"No driver ships for '{row.slug}' in this release.")
        return _driver(spec, self._values(row)).probe()

    def read_inventory(self, row: Connector) -> list[dict]:
        """Read every inventory endpoint the connector declares. Raises on failure."""
        spec = BY_SLUG.get(row.slug)
        if not spec:
            raise ConnectorError(f"No driver ships for '{row.slug}' in this release.")
        return _driver(spec, self._values(row)).sync()

    # -------------------------------------------------------------- helpers
    def _values(self, row: Connector) -> dict[str, Any]:
        """Config merged with credentials, plus any OAuth token standing in.

        An OAuth-backed connector borrows the access token from its connection
        rather than storing a second copy, so revoking the connection revokes
        the connector with it.
        """
        values: dict[str, Any] = {**(row.config or {}), **(row.credentials or {})}
        if row.oauth_connection_id:
            token = _oauth_access_token(row.oauth_connection_id)
            if token:
                values.setdefault("accessToken", token)
                values.setdefault("token", token)
        return values

    @staticmethod
    def _clean(payload: dict | None) -> dict:
        """Drop empty values so a blank form field never overwrites a stored one."""
        return {k: v for k, v in (payload or {}).items() if v not in (None, "")}

    def _verify(self, db: Session, row: Connector, spec: ConnectorSpec) -> None:
        try:
            _driver(spec, self._values(row)).probe()
        except ConnectorError as exc:
            row.status = "Error"
            row.last_error = str(exc)
        else:
            row.status = "Installed"
            row.last_error = None
        db.commit()


def _oauth_access_token(connection_id: str) -> str:
    """Fetch a live access token for a connection, refreshing it if it has expired.

    Imported lazily: `oauth_service` imports this module's `ConnectorError`, so
    a module-level import in the other direction would be circular.
    """
    try:
        from app.db.session import SessionLocal
        from app.services.oauth_service import oauth_service

        with SessionLocal() as db:
            return oauth_service.access_token(db, connection_id)
    except Exception:  # noqa: BLE001 - a missing token degrades to "unauthenticated"
        log.warning("Could not resolve OAuth token for %s", connection_id, exc_info=True)
        return ""


connector_service = ConnectorService()
