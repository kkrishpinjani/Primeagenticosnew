"""CrewAI pillar endpoints (Sprint 22): dashboard, task templates, execution
history, logs, engine status and insights layered over the existing
`dynamic_crew`/`crewai_engine` services and the `AgentRun`/`EventRecord`
ledgers. Crew/agent/tool CRUD itself is not duplicated here — it lives at
`/crew/*`, `/agents/*` and `/tools/*` and is reused as-is by the frontend.
"""

from rest_framework import status
from rest_framework.response import Response

from app.schemas.agent import CrewTaskIn
from app.services.crewai_dashboard_service import crewai_dashboard_service
from app.services.dynamic_crew import dynamic_crew
from core.api import parse
from core.db import ServiceView


class CrewAiDashboardView(ServiceView):
    def get(self, request):
        return Response(crewai_dashboard_service.dashboard(self.db).model_dump(mode="json"))


class CrewAiEngineStatusView(ServiceView):
    def get(self, request):
        return Response(crewai_dashboard_service.engine_status().model_dump(mode="json"))


class CrewAiInsightsView(ServiceView):
    def get(self, request):
        return Response(crewai_dashboard_service.insights(self.db).model_dump(mode="json"))


class CrewAiExecutionListView(ServiceView):
    def get(self, request):
        params = request.query_params
        page = int(params.get("page", 1))
        page_size = int(params.get("pageSize", 50))
        result = crewai_dashboard_service.executions(self.db, page, page_size)
        return Response(result.model_dump(mode="json"))


class CrewAiLogsView(ServiceView):
    def get(self, request):
        params = request.query_params
        before_id = params.get("beforeId")
        limit = int(params.get("limit", 100))
        result = crewai_dashboard_service.logs(
            self.db, int(before_id) if before_id else None, limit
        )
        return Response(result.model_dump(mode="json"))


class CrewAiTaskListView(ServiceView):
    def get(self, request, crew_id):
        tasks = [
            dynamic_crew.task_out(t).model_dump(mode="json")
            for t in dynamic_crew.list_tasks(self.db, crew_id)
        ]
        return Response({"tasks": tasks})

    def post(self, request, crew_id):
        task = dynamic_crew.create_task(self.db, crew_id, parse(CrewTaskIn, request))
        return Response(
            dynamic_crew.task_out(task).model_dump(mode="json"),
            status=status.HTTP_201_CREATED,
        )


class CrewAiTaskDetailView(ServiceView):
    def put(self, request, task_id):
        task = dynamic_crew.update_task(self.db, task_id, parse(CrewTaskIn, request))
        return Response(dynamic_crew.task_out(task).model_dump(mode="json"))

    def delete(self, request, task_id):
        dynamic_crew.delete_task(self.db, task_id)
        return Response(status=status.HTTP_204_NO_CONTENT)
