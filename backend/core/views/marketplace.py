"""Enterprise AI Marketplace & Asset Hub endpoints (Sprint 19).

Everything lives under `/api/v1/marketplace/*`. `app/models/platform.py`'s
`MarketplaceListing` (Sprint 1) and `integrations/marketplace/*` (Sprint 7,
`core/views/integrations.py`) already answer `/marketplace` (bare),
`/marketplace/publish` and `/marketplace/<id>/install` — none of those exact
paths are reused here, so both marketplaces keep working side by side; see
`app/models/marketplace_hub.py` for why this is a distinct catalog layer
rather than a replacement.

Read access (browse, dashboard, catalog, versions, certifications, ratings,
collections, reports) is open to any signed-in user; publishing, editing,
deleting, certifying and generating reports require the administrator role,
matching every other governance-flavoured module in this platform
(`research.py`, `governance.py`). Installing and rating an asset are actions
any signed-in user takes on their own behalf and need no elevated role.
"""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response

from app.schemas.marketplace import (
    AssetCertifyRequest,
    AssetPublishRequest,
    AssetRatingRequest,
    AssetUpdateRequest,
    MarketplaceReportRequest,
)
from app.services.asset_catalog_service import asset_catalog_service
from app.services.asset_publishing_service import asset_publishing_service
from app.services.asset_service import asset_service
from app.services.collection_service import collection_service
from app.services.marketplace_dashboard_service import marketplace_dashboard_service
from app.services.marketplace_report_service import marketplace_report_service
from core.api import parse
from core.db import ServiceView
from core.permissions import IsAdmin


class MarketplaceView(ServiceView):
    """Read access for any signed-in user; write routes add `IsAdmin` via
    `AdminMarketplaceView`."""

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system") or "system"


class AdminMarketplaceView(MarketplaceView):
    permission_classes = [IsAdmin]


def _forbidden() -> Response:
    return Response({"detail": "Administrator role required."}, status=status.HTTP_403_FORBIDDEN)


# ======================================================================== Dashboard
class MarketplaceDashboardView(MarketplaceView):
    def get(self, request):
        return Response(marketplace_dashboard_service.dashboard(self.db))


# ============================================================================ Assets
class AssetListView(MarketplaceView):
    def get(self, request):
        params = request.query_params
        assets = asset_catalog_service.search(
            self.db,
            q=params.get("q"),
            asset_type=params.get("assetType"),
            status=params.get("status"),
            visibility=params.get("visibility"),
            tag=params.get("tag"),
        )
        return Response({"assets": [asset_service.to_out(a) for a in assets]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        asset = asset_publishing_service.publish(self.db, parse(AssetPublishRequest, request), self.actor)
        return Response(asset_service.to_out(asset), status=status.HTTP_201_CREATED)


class AssetDetailView(MarketplaceView):
    def get(self, request, asset_id):
        return Response(asset_service.to_out(asset_service.get(self.db, asset_id)))

    def put(self, request, asset_id):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        asset = asset_service.update(self.db, asset_id, parse(AssetUpdateRequest, request), self.actor)
        return Response(asset_service.to_out(asset))

    patch = put

    def delete(self, request, asset_id):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        asset_service.delete(self.db, asset_id, self.actor)
        return Response(status=status.HTTP_204_NO_CONTENT)


class AssetInstallView(MarketplaceView):
    def post(self, request, asset_id):
        return Response(asset_service.install(self.db, asset_id, self.actor))


class AssetCertifyView(AdminMarketplaceView):
    def post(self, request, asset_id):
        asset = asset_service.get(self.db, asset_id)
        payload = parse(AssetCertifyRequest, request)
        certification = asset_publishing_service.certify(self.db, asset, self.actor, payload.comments)
        return Response(asset_service.certification_out(certification), status=status.HTTP_201_CREATED)


class AssetVersionListView(MarketplaceView):
    def get(self, request, asset_id):
        versions = asset_service.versions(self.db, asset_id)
        return Response({"versions": [asset_service.version_out(v) for v in versions]})


class AssetCertificationListView(MarketplaceView):
    def get(self, request, asset_id):
        certifications = asset_service.certifications(self.db, asset_id)
        return Response({"certifications": [asset_service.certification_out(c) for c in certifications]})


class AssetRatingListView(MarketplaceView):
    def get(self, request, asset_id):
        ratings = asset_service.ratings(self.db, asset_id)
        return Response({"ratings": [asset_service.rating_out(r) for r in ratings]})

    def post(self, request, asset_id):
        payload = parse(AssetRatingRequest, request)
        rating = asset_service.add_rating(self.db, asset_id, payload, self.actor)
        return Response(asset_service.rating_out(rating), status=status.HTTP_201_CREATED)


# ======================================================================= Collections
class CollectionListView(MarketplaceView):
    def get(self, request):
        collections = collection_service.list(self.db)
        return Response({"collections": [collection_service.to_out(self.db, c) for c in collections]})


# =========================================================================== Reports
class MarketplaceReportListView(MarketplaceView):
    def get(self, request):
        reports = marketplace_report_service.list(self.db)
        return Response({"reports": [marketplace_report_service.to_out(r) for r in reports]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        payload = parse(MarketplaceReportRequest, request)
        report = marketplace_report_service.generate(self.db, payload.reportType, self.actor)
        return Response(marketplace_report_service.to_out(report), status=status.HTTP_201_CREATED)


class MarketplaceReportDetailView(MarketplaceView):
    def get(self, request, report_id):
        return Response(marketplace_report_service.to_out(marketplace_report_service.get(self.db, report_id)))


class MarketplaceReportExportView(MarketplaceView):
    def get(self, request, report_id):
        return Response(marketplace_report_service.export(self.db, report_id))


# ============================================================================ Search
class MarketplaceSearchView(MarketplaceView):
    def get(self, request):
        query = request.query_params.get("q", "")
        assets = asset_catalog_service.search(self.db, q=query)
        collections = [
            c for c in collection_service.list(self.db) if query.lower() in c.name.lower()
        ] if query else []
        return Response(
            {
                "assets": [asset_service.to_out(a) for a in assets],
                "collections": [collection_service.to_out(self.db, c) for c in collections],
            }
        )
