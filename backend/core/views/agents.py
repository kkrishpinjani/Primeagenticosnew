"""Agent management and execution. Ported from `app/api/v1/agents.py`."""

from rest_framework import status
from rest_framework.response import Response

from app.schemas.agent import (
    AgentCloneRequest,
    AgentCreate,
    AgentExecutionRequest,
    AgentOut,
    AgentRunOut,
    AgentUpdate,
)
from app.services.agent_factory import agent_factory
from core.api import dump, dump_many, parse
from core.db import ServiceView


class AgentListView(ServiceView):
    def get(self, request):
        return Response(
            {"agents": dump_many(AgentOut, agent_factory.list_agents(self.db))}
        )

    def post(self, request):
        agent = agent_factory.create(self.db, parse(AgentCreate, request))
        return Response(dump(AgentOut, agent), status=status.HTTP_201_CREATED)


class AgentDetailView(ServiceView):
    def get(self, request, agent_id):
        return Response(dump(AgentOut, agent_factory.get(self.db, agent_id)))

    def put(self, request, agent_id):
        agent = agent_factory.update(self.db, agent_id, parse(AgentUpdate, request))
        return Response(dump(AgentOut, agent))

    def delete(self, request, agent_id):
        agent_factory.delete(self.db, agent_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class AgentCloneView(ServiceView):
    def post(self, request, agent_id):
        payload = parse(AgentCloneRequest, request)
        agent = agent_factory.clone(self.db, agent_id, payload.name)
        return Response(dump(AgentOut, agent), status=status.HTTP_201_CREATED)


class AgentEnableView(ServiceView):
    def post(self, request, agent_id):
        agent = agent_factory.set_enabled(self.db, agent_id, True)
        return Response(dump(AgentOut, agent))


class AgentDisableView(ServiceView):
    def post(self, request, agent_id):
        agent = agent_factory.set_enabled(self.db, agent_id, False)
        return Response(dump(AgentOut, agent))


class AgentExecuteView(ServiceView):
    def post(self, request, agent_id):
        result = agent_factory.execute(
            self.db, agent_id, parse(AgentExecutionRequest, request)
        )
        return Response(result.model_dump(mode="json"))


class AgentRunsView(ServiceView):
    def get(self, request, agent_id):
        return Response(dump_many(AgentRunOut, agent_factory.runs(self.db, agent_id)))


class AgentToolsView(ServiceView):
    def post(self, request, agent_id):
        agent = agent_factory.attach_tool(
            self.db, agent_id, (request.data or {}).get("toolId", "")
        )
        return Response(dump(AgentOut, agent))


class AgentToolDetailView(ServiceView):
    def delete(self, request, agent_id, tool_id):
        agent = agent_factory.detach_tool(self.db, agent_id, tool_id)
        return Response(dump(AgentOut, agent))
