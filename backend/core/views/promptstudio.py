"""Prompt Engineering Studio endpoints (Sprint 9).

Everything lives under `/api/v1/prompt-studio/*`, matching the paths
`frontend/services/promptStudio.ts` calls. Same read/write split as every
other studio in this platform: any signed-in user can read; only an
administrator can create, execute, test, optimize, or delete — executing a
prompt or running the optimizer both make real outbound calls to the local
Ollama server, which is not an ordinary user's decision to trigger freely.
"""

from __future__ import annotations

from datetime import UTC, datetime

from rest_framework import status
from rest_framework.response import Response
from sqlalchemy import func, select

from app.models.promptstudio import Prompt, PromptExecution
from app.schemas.promptstudio import (
    PromptChainExecuteRequest,
    PromptChainRequest,
    PromptChainStepReorderRequest,
    PromptChainStepRequest,
    PromptCollectionRequest,
    PromptExecutionRequest,
    PromptRequest,
    PromptTestRequest,
)
from app.services.prompt_analytics_service import prompt_analytics_service
from app.services.prompt_chain_service import prompt_chain_service
from app.services.prompt_editor_service import prompt_editor_service
from app.services.prompt_execution_service import prompt_execution_service
from app.services.prompt_library_service import prompt_library_service
from app.services.prompt_optimizer_service import prompt_optimizer_service
from app.services.prompt_test_service import prompt_test_service
from core.api import parse
from core.db import ServiceView
from core.permissions import IsAdmin


class PromptStudioView(ServiceView):
    """Read access for any signed-in user; the write routes add `IsAdmin`."""

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system") or "system"


class AdminPromptStudioView(PromptStudioView):
    permission_classes = [IsAdmin]


# ==================================================================== Dashboard
class PromptStudioDashboardView(PromptStudioView):
    def get(self, request):
        db = self.db
        today_start = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0, tzinfo=None)

        total_prompts = db.scalar(select(func.count(Prompt.id))) or 0
        approved_prompts = (
            db.scalar(
                select(func.count(Prompt.id)).where(Prompt.status.in_(["Approved", "Production"]))
            )
            or 0
        )
        executions_today = (
            db.scalar(
                select(func.count(PromptExecution.id)).where(PromptExecution.executed_at >= today_start)
            )
            or 0
        )

        recent = list(db.scalars(select(PromptExecution).order_by(PromptExecution.executed_at.desc()).limit(200)))
        count = len(recent)
        avg_latency = round(sum(r.latency_ms for r in recent) / count) if count else 0
        avg_tokens = round(sum(r.total_tokens for r in recent) / count) if count else 0
        avg_cost = round(sum(r.cost for r in recent) / count, 4) if count else 0.0

        return Response(
            {
                "totalPrompts": total_prompts,
                "approvedPrompts": approved_prompts,
                "executionsToday": executions_today,
                "averageLatencyMs": avg_latency,
                "averageTokens": avg_tokens,
                "averageCost": avg_cost,
            }
        )


# ======================================================================= Prompts
class PromptListView(PromptStudioView):
    def get(self, request):
        return Response({"prompts": [prompt_editor_service.to_out(p) for p in prompt_editor_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        prompt = prompt_editor_service.create(self.db, parse(PromptRequest, request), self.actor)
        return Response(prompt_editor_service.to_out(prompt), status=status.HTTP_201_CREATED)


class PromptImportView(AdminPromptStudioView):
    def post(self, request):
        prompt = prompt_editor_service.import_prompt(self.db, request.data or {}, self.actor)
        return Response(prompt_editor_service.to_out(prompt), status=status.HTTP_201_CREATED)


class PromptDetailView(AdminPromptStudioView):
    def get(self, request, prompt_id):
        return Response(prompt_editor_service.to_out(prompt_editor_service.get(self.db, prompt_id)))

    def put(self, request, prompt_id):
        prompt = prompt_editor_service.update(self.db, prompt_id, parse(PromptRequest, request))
        return Response(prompt_editor_service.to_out(prompt))

    patch = put

    def delete(self, request, prompt_id):
        prompt_editor_service.delete(self.db, prompt_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PromptDuplicateView(AdminPromptStudioView):
    def post(self, request, prompt_id):
        copy = prompt_editor_service.duplicate(self.db, prompt_id, self.actor)
        return Response(prompt_editor_service.to_out(copy), status=status.HTTP_201_CREATED)


class PromptArchiveView(AdminPromptStudioView):
    def post(self, request, prompt_id):
        prompt = prompt_editor_service.archive(self.db, prompt_id)
        return Response(prompt_editor_service.to_out(prompt))


class PromptExportView(PromptStudioView):
    def get(self, request, prompt_id):
        return Response(prompt_editor_service.export(self.db, prompt_id))


# ================================================================== Executions
class PromptExecutionListView(PromptStudioView):
    def get(self, request):
        return Response(
            {"executions": [prompt_execution_service.to_out(e) for e in prompt_execution_service.list(self.db)]}
        )

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        execution = prompt_execution_service.execute(self.db, parse(PromptExecutionRequest, request))
        return Response(prompt_execution_service.to_out(execution), status=status.HTTP_201_CREATED)


# ====================================================================== Chains
class PromptChainListView(PromptStudioView):
    def get(self, request):
        return Response({"chains": [prompt_chain_service.to_out(c) for c in prompt_chain_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        chain = prompt_chain_service.create(self.db, parse(PromptChainRequest, request), self.actor)
        return Response(prompt_chain_service.to_out(chain), status=status.HTTP_201_CREATED)


class PromptChainDetailView(AdminPromptStudioView):
    def put(self, request, chain_id):
        chain = prompt_chain_service.update(self.db, chain_id, parse(PromptChainRequest, request))
        return Response(prompt_chain_service.to_out(chain))

    patch = put

    def delete(self, request, chain_id):
        prompt_chain_service.delete(self.db, chain_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _prompt_names(db) -> dict[str, str]:
    return {p.prompt_id: p.name for p in db.scalars(select(Prompt))}


class PromptChainStepListView(PromptStudioView):
    def get(self, request, chain_id):
        names = _prompt_names(self.db)
        steps = prompt_chain_service.list_steps(self.db, chain_id)
        return Response(
            {"steps": [prompt_chain_service.step_out(s, names.get(s.prompt_id, s.prompt_id)) for s in steps]}
        )

    def post(self, request, chain_id):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        step = prompt_chain_service.add_step(self.db, chain_id, parse(PromptChainStepRequest, request), self.actor)
        names = _prompt_names(self.db)
        return Response(
            prompt_chain_service.step_out(step, names.get(step.prompt_id, step.prompt_id)),
            status=status.HTTP_201_CREATED,
        )


class PromptChainStepReorderView(AdminPromptStudioView):
    def put(self, request, chain_id):
        payload = parse(PromptChainStepReorderRequest, request)
        names = _prompt_names(self.db)
        steps = prompt_chain_service.reorder_steps(self.db, chain_id, payload.stepIds)
        return Response(
            {"steps": [prompt_chain_service.step_out(s, names.get(s.prompt_id, s.prompt_id)) for s in steps]}
        )


class PromptChainStepDetailView(AdminPromptStudioView):
    def delete(self, request, chain_id, step_id):
        prompt_chain_service.remove_step(self.db, chain_id, step_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PromptChainExecuteView(AdminPromptStudioView):
    def post(self, request, chain_id):
        run = prompt_chain_service.execute(self.db, chain_id, parse(PromptChainExecuteRequest, request), self.actor)
        return Response(prompt_chain_service.run_out(run), status=status.HTTP_201_CREATED)


class PromptChainRunListView(PromptStudioView):
    def get(self, request, chain_id):
        runs = prompt_chain_service.list_runs(self.db, chain_id)
        return Response({"runs": [prompt_chain_service.run_out(r) for r in runs]})


# ======================================================================= Tests
class PromptTestListView(PromptStudioView):
    def get(self, request):
        return Response({"tests": [prompt_test_service.to_out(t) for t in prompt_test_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        test = prompt_test_service.run(self.db, parse(PromptTestRequest, request))
        return Response(prompt_test_service.to_out(test), status=status.HTTP_201_CREATED)


# ================================================================ Optimization
class PromptOptimizeView(AdminPromptStudioView):
    def post(self, request, prompt_id):
        optimization = prompt_optimizer_service.optimize(self.db, prompt_id)
        return Response(prompt_optimizer_service.to_out(optimization), status=status.HTTP_201_CREATED)


# ==================================================================== Analytics
class PromptAnalyticsView(PromptStudioView):
    def get(self, request):
        return Response({"analytics": prompt_analytics_service.analytics(self.db)})


# =================================================================== Collections
class PromptCollectionListView(PromptStudioView):
    def get(self, request):
        return Response(
            {"collections": [prompt_library_service.to_out(c) for c in prompt_library_service.list(self.db)]}
        )

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        collection = prompt_library_service.create(self.db, parse(PromptCollectionRequest, request), self.actor)
        return Response(prompt_library_service.to_out(collection), status=status.HTTP_201_CREATED)


class PromptCollectionDetailView(AdminPromptStudioView):
    def delete(self, request, collection_id):
        prompt_library_service.delete(self.db, collection_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _forbidden() -> Response:
    return Response(
        {"detail": "Administrator role required."}, status=status.HTTP_403_FORBIDDEN
    )
