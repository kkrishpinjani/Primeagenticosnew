"""Dashboard, health and system status.

The aggregation logic lives in `app/services/dashboard.py` — moved there
verbatim from the FastAPI router, decorators stripped — so these views are only
routing.
"""

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from app.services import dashboard as dashboard_service
from core.db import ServiceView


@api_view(["GET"])
@permission_classes([AllowAny])
def health(request):
    return Response(dashboard_service.health())


class SystemServicesView(ServiceView):
    def get(self, request):
        return Response(dashboard_service.system_services(self.db))


class DashboardOverviewView(ServiceView):
    def get(self, request):
        # The payload carries a `viewer` block, so the principal is passed in.
        return Response(dashboard_service.overview(self.db, request.user))
