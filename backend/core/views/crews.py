"""Dynamic crew endpoints. Ported from `app/api/v1/crews.py`."""

from rest_framework import status
from rest_framework.response import Response

from app.schemas.agent import CrewCreate, CrewUpdate
from app.services.dynamic_crew import dynamic_crew
from core.api import parse
from core.db import ServiceView


class CrewListView(ServiceView):
    def get(self, request):
        crews = [
            dynamic_crew.to_out(c).model_dump(mode="json")
            for c in dynamic_crew.list_crews(self.db)
        ]
        return Response({"crews": crews})

    def post(self, request):
        crew = dynamic_crew.create(self.db, parse(CrewCreate, request))
        return Response(
            dynamic_crew.to_out(crew).model_dump(mode="json"),
            status=status.HTTP_201_CREATED,
        )


class CrewDetailView(ServiceView):
    def get(self, request, crew_id):
        crew = dynamic_crew.get(self.db, crew_id)
        return Response(dynamic_crew.to_out(crew).model_dump(mode="json"))

    def put(self, request, crew_id):
        crew = dynamic_crew.update(self.db, crew_id, parse(CrewUpdate, request))
        return Response(dynamic_crew.to_out(crew).model_dump(mode="json"))

    def delete(self, request, crew_id):
        dynamic_crew.delete(self.db, crew_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CrewExecuteView(ServiceView):
    def post(self, request, crew_id):
        brief = (request.data or {}).get("brief") or "Execute the assigned objective."
        result = dynamic_crew.execute(self.db, crew_id, brief)
        return Response(result.model_dump(mode="json"))


class CrewPauseView(ServiceView):
    def post(self, request, crew_id):
        crew = dynamic_crew.set_status(self.db, crew_id, "Paused")
        return Response(dynamic_crew.to_out(crew).model_dump(mode="json"))


class CrewStopView(ServiceView):
    def post(self, request, crew_id):
        crew = dynamic_crew.set_status(self.db, crew_id, "Idle")
        return Response(dynamic_crew.to_out(crew).model_dump(mode="json"))
