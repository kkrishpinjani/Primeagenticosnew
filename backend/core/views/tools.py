"""Tool catalogue. Ported from `app/api/v1/tools.py`."""

from rest_framework import status
from rest_framework.response import Response

from app.core.errors import HTTPException
from app.schemas.agent import ToolExecuteRequest, ToolSummary
from app.services.tool_loader import tool_loader
from core.api import dump, dump_many, parse
from core.db import ServiceView


def _require(db, tool_id: str):
    tool = tool_loader.get(db, tool_id)
    if not tool:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Tool '{tool_id}' was not found",
        )
    return tool


class ToolListView(ServiceView):
    def get(self, request):
        return Response({"tools": dump_many(ToolSummary, tool_loader.list_tools(self.db))})


class ToolDetailView(ServiceView):
    def get(self, request, tool_id):
        return Response(dump(ToolSummary, _require(self.db, tool_id)))


class ToolExecuteView(ServiceView):
    def post(self, request, tool_id):
        tool = _require(self.db, tool_id)
        payload = parse(ToolExecuteRequest, request)
        # The catalogue's "Execute" button sends no arguments; give each tool a
        # representative payload so the click does real work.
        args = payload.input or tool_loader.default_payload(tool)
        return Response(tool_loader.execute(self.db, tool, args).model_dump(mode="json"))


class ToolToggleView(ServiceView):
    def post(self, request, tool_id):
        tool = _require(self.db, tool_id)
        tool.status = "Disabled" if tool.status == "Loaded" else "Loaded"
        self.db.commit()
        self.db.refresh(tool)
        return Response(dump(ToolSummary, tool))
