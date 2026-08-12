"""Multi-tenancy: context propagation and query scoping.

A leaky tenant filter is a data-breach path, so these tests assert both
directions — that a tenant sees its own rows, and that it does *not* see
another's.
"""

import pytest
from sqlalchemy import select

from app.core.tenant import (
    TENANT_SCOPED_MODELS,
    TenantContext,
    assign_tenant,
    current_tenant,
    owns,
    scoped,
    tenant_from_user,
    tenant_scope,
)
from app.models.user import Organization, User
from app.services.platform_service import admin_service


@pytest.fixture()
def orgs(db):
    acme = Organization(name="Acme", slug="acme")
    globex = Organization(name="Globex", slug="globex")
    db.add_all([acme, globex])
    db.commit()
    db.refresh(acme)
    db.refresh(globex)
    return acme, globex


@pytest.fixture()
def users(db, orgs):
    acme, globex = orgs
    rows = [
        User(email="a1@acme.test", full_name="Acme One", hashed_password="x",
             organization_id=acme.id),
        User(email="a2@acme.test", full_name="Acme Two", hashed_password="x",
             organization_id=acme.id),
        User(email="g1@globex.test", full_name="Globex One", hashed_password="x",
             organization_id=globex.id),
        # Predates tenancy: no organisation at all.
        User(email="legacy@old.test", full_name="Legacy", hashed_password="x"),
    ]
    db.add_all(rows)
    db.commit()
    return rows


class TestContext:
    def test_defaults_to_unscoped(self):
        """Background work with no request behind it must see everything."""
        assert current_tenant().is_scoped is False

    def test_scope_binds_and_restores(self):
        outer = current_tenant()
        with tenant_scope(TenantContext(organization_id=7)) as ctx:
            assert ctx.organization_id == 7
            assert current_tenant().organization_id == 7
        # The previous context must be restored, not left dangling.
        assert current_tenant() == outer

    def test_nested_scopes_unwind_correctly(self):
        with tenant_scope(TenantContext(organization_id=1)):
            with tenant_scope(TenantContext(organization_id=2)):
                assert current_tenant().organization_id == 2
            assert current_tenant().organization_id == 1

    def test_superuser_is_not_scoped(self):
        """A superuser reads across tenants deliberately, and it is recorded."""
        ctx = TenantContext(organization_id=1, is_superuser=True)
        assert ctx.is_scoped is False

    def test_context_derived_from_user(self, db, orgs):
        acme, _ = orgs
        user = User(
            email="ctx@acme.test", full_name="Ctx", hashed_password="x",
            organization_id=acme.id,
        )
        db.add(user)
        db.commit()

        ctx = tenant_from_user(user)
        assert ctx.organization_id == acme.id
        assert ctx.organization_slug == "acme"
        assert ctx.is_scoped is True


class TestScoping:
    def test_tenant_sees_only_its_own_rows(self, db, orgs, users):
        acme, _ = orgs
        with tenant_scope(TenantContext(organization_id=acme.id)):
            rows = list(db.scalars(scoped(select(User), User)))

        emails = {u.email for u in rows}
        assert "a1@acme.test" in emails
        assert "a2@acme.test" in emails
        # The decisive assertion: the other tenant is invisible.
        assert "g1@globex.test" not in emails

    def test_other_tenant_sees_its_own(self, db, orgs, users):
        _, globex = orgs
        with tenant_scope(TenantContext(organization_id=globex.id)):
            emails = {u.email for u in db.scalars(scoped(select(User), User))}

        assert emails >= {"g1@globex.test"}
        assert "a1@acme.test" not in emails

    def test_legacy_untenanted_rows_stay_visible(self, db, orgs, users):
        """Switching tenancy on must not make existing data vanish."""
        acme, _ = orgs
        with tenant_scope(TenantContext(organization_id=acme.id)):
            emails = {u.email for u in db.scalars(scoped(select(User), User))}
        assert "legacy@old.test" in emails

    def test_unscoped_context_sees_everything(self, db, users):
        rows = list(db.scalars(scoped(select(User), User)))
        assert len(rows) == 4

    def test_superuser_sees_every_tenant(self, db, orgs, users):
        acme, _ = orgs
        with tenant_scope(
            TenantContext(organization_id=acme.id, is_superuser=True)
        ):
            emails = {u.email for u in db.scalars(scoped(select(User), User))}
        assert "g1@globex.test" in emails

    def test_scoping_a_model_without_a_tenant_column_is_a_noop(self, db):
        from app.models.workflow import Workflow

        stmt = select(Workflow)
        with tenant_scope(TenantContext(organization_id=1)):
            # Unchanged: Workflow is shared by design, not isolated.
            assert str(scoped(stmt, Workflow)) == str(stmt)


class TestOwnership:
    def test_assign_stamps_the_active_tenant(self, db, orgs):
        acme, _ = orgs
        user = User(email="new@acme.test", full_name="New", hashed_password="x")

        with tenant_scope(TenantContext(organization_id=acme.id)):
            assign_tenant(user)

        assert user.organization_id == acme.id

    def test_assign_does_not_overwrite_an_existing_owner(self, db, orgs):
        acme, globex = orgs
        user = User(
            email="own@globex.test", full_name="Own", hashed_password="x",
            organization_id=globex.id,
        )
        with tenant_scope(TenantContext(organization_id=acme.id)):
            assign_tenant(user)

        assert user.organization_id == globex.id

    def test_owns_rejects_another_tenants_row(self, db, orgs, users):
        acme, globex = orgs
        theirs = db.scalar(select(User).where(User.email == "g1@globex.test"))

        with tenant_scope(TenantContext(organization_id=acme.id)):
            assert owns(theirs) is False

    def test_owns_accepts_own_and_legacy_rows(self, db, orgs, users):
        acme, _ = orgs
        mine = db.scalar(select(User).where(User.email == "a1@acme.test"))
        legacy = db.scalar(select(User).where(User.email == "legacy@old.test"))

        with tenant_scope(TenantContext(organization_id=acme.id)):
            assert owns(mine) is True
            assert owns(legacy) is True


class TestAdminIsolation:
    def test_admin_user_list_is_tenant_scoped(self, db, orgs, users):
        """The real leak path: the admin console listing every tenant's users."""
        acme, _ = orgs
        with tenant_scope(TenantContext(organization_id=acme.id)):
            listed = {u.email for u in admin_service.users(db)}

        assert "a1@acme.test" in listed
        assert "g1@globex.test" not in listed


class TestAudit:
    def test_scoped_models_declare_their_tenant_column(self):
        """The audited list and the models must not drift apart."""
        import app.models as models

        for name in TENANT_SCOPED_MODELS:
            model = getattr(models, name)
            column = getattr(model, "__tenant_column__", None)
            assert column, f"{name} is listed as scoped but declares no tenant column"
            assert hasattr(model, column)
