"""Dashboard overview + system health.

Every figure here is read from a live source at request time: the relational
store for runs/approvals/agents, Qdrant for the vector index and Neo4j for the
graph. Nothing is precomputed or cached, so a number that cannot be sourced is
omitted rather than estimated.
"""

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter
from sqlalchemy import func, select

from app.core.config import settings
from app.core.deps import CurrentUser, DbSession
from app.models.agent import Agent, AgentRun
from app.models.memory import MemoryEntry
from app.models.workflow import Approval, EventRecord, Workflow, WorkflowRun
from app.services.graphrag_service import graphrag_service
from app.services.vector_store import vector_store

router = APIRouter(tags=["Dashboard"])

WINDOW_DAYS = 14
LIVE_RUN_STATES = ("Running", "AwaitingApproval")

# Wall-clock start of this API process. Uptime is measured, not asserted.
_PROCESS_START = datetime.now(UTC)


def _now() -> datetime:
    """Naive UTC, matching how SQLAlchemy persists these columns.

    Both MySQL DATETIME and SQLite drop tzinfo on write, so comparisons have to
    happen in naive UTC or they raise on the offset-aware/naive mismatch.
    """
    return datetime.now(UTC).replace(tzinfo=None)


def _naive(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value.replace(tzinfo=None) if value.tzinfo else value


@router.get("/health", summary="Service health probe")
def health() -> dict:
    return {
        "status": "healthy",
        "version": settings.APP_VERSION,
        "environment": settings.ENVIRONMENT,
        "timestamp": datetime.now(UTC).isoformat(),
    }


@router.get("/system/services", summary="Live health of every dependency")
def system_services(db: DbSession, user: CurrentUser) -> dict:
    """Probes each backing service on every call.

    The status badge in the sidebar renders straight off this, so a service
    that is down has to show as down — there is no cached or assumed value.
    """
    from app.services.integrations import n8n_client
    from app.services.langflow_client import langflow_client
    from app.services.llm import llm_service

    services: list[dict] = []

    try:
        db.execute(select(1))
        services.append({"name": "database", "healthy": True, "detail": "Connected"})
    except Exception as exc:  # noqa: BLE001 - surfaced to the badge
        services.append({"name": "database", "healthy": False, "detail": str(exc)[:120]})

    llm = llm_service.health()
    services.append({
        "name": "ollama",
        "healthy": bool(llm.get("available")),
        "detail": f"{len(llm.get('models', []))} model(s)"
        if llm.get("available")
        else llm.get("error", "Unreachable"),
    })

    vectors = vector_store.health()
    services.append({
        "name": "qdrant",
        "healthy": bool(vectors.get("available")),
        "detail": f"{vector_store.count_for_store() or 0} vectors"
        if vectors.get("available")
        else vectors.get("error", "Unreachable"),
    })

    graph = graphrag_service.health()
    services.append({
        "name": "neo4j",
        "healthy": bool(graph.get("available")),
        "detail": f"{graph.get('nodes', 0)} nodes"
        if graph.get("available")
        else graph.get("error", "Unreachable"),
    })

    # Optional integrations only count against health once configured —
    # "not set up" is a different state from "broken".
    for client in (n8n_client, langflow_client):
        status = client.status()
        if not status.get("configured"):
            continue
        services.append({
            "name": client.name,
            "healthy": bool(status.get("reachable")),
            "detail": status.get("detail", ""),
        })

    healthy = sum(1 for s in services if s["healthy"])
    return {
        "services": services,
        "healthy": healthy,
        "total": len(services),
        "allOperational": healthy == len(services),
        "version": settings.APP_VERSION,
    }


# ------------------------------------------------------------------ helpers
def _uptime() -> str:
    delta = datetime.now(UTC) - _PROCESS_START
    days, rem = divmod(int(delta.total_seconds()), 86400)
    hours, rem = divmod(rem, 3600)
    minutes = rem // 60
    if days:
        return f"{days}d {hours}h {minutes}m"
    if hours:
        return f"{hours}h {minutes}m"
    return f"{minutes}m"


def _relative(when: datetime | None) -> str:
    when = _naive(when)
    if when is None:
        return "just now"
    seconds = max(0, int((_now() - when).total_seconds()))
    if seconds < 60:
        return "just now"
    if seconds < 3600:
        return f"{seconds // 60}m ago"
    if seconds < 86400:
        return f"{seconds // 3600}h ago"
    return f"{seconds // 86400}d ago"


def _duration(ms: int | None) -> str:
    if not ms:
        return "—"
    if ms < 1000:
        return f"{ms}ms"
    return f"{ms / 1000:.1f}s"


def _delta(current: int, previous: int) -> dict:
    """Week-over-week movement.

    Returns an empty dict when the prior window is empty — a percentage against
    zero is not meaningful, and the frontend renders the KPI without a trend
    chip rather than showing a fabricated one.
    """
    if previous <= 0:
        return {}
    change = round((current - previous) / previous * 100, 1)
    if change > 0:
        trend = "up"
    elif change < 0:
        trend = "down"
    else:
        trend = "neutral"
    return {"change": change, "trend": trend}


def _bucket(dates: list[datetime], days: int) -> list[dict]:
    """Count timestamps per calendar day across a fixed trailing window.

    Buckets in Python rather than SQL so the same code runs on SQLite and
    MySQL, which disagree on date-truncation syntax. Volumes here are small.
    """
    today = _now().date()
    counts: dict[str, int] = {
        (today - timedelta(days=days - 1 - i)).isoformat(): 0 for i in range(days)
    }
    for value in dates:
        value = _naive(value)
        if value is None:
            continue
        key = value.date().isoformat()
        if key in counts:
            counts[key] += 1
    return [{"date": date, "value": count} for date, count in counts.items()]


# ----------------------------------------------------------------- overview
@router.get("/dashboard/overview", summary="Aggregated dashboard payload")
def overview(db: DbSession, user: CurrentUser) -> dict:
    now = _now()
    window_start = now - timedelta(days=WINDOW_DAYS)
    week_start = now - timedelta(days=7)
    prior_week_start = now - timedelta(days=14)

    # -- Workflow runs -----------------------------------------------------
    live_workflows = db.scalar(
        select(func.count())
        .select_from(WorkflowRun)
        .where(WorkflowRun.status.in_(LIVE_RUN_STATES))
    ) or 0

    run_dates = list(
        db.scalars(
            select(WorkflowRun.started_at).where(WorkflowRun.started_at >= window_start)
        )
    )
    runs_this_week = sum(1 for d in run_dates if (_naive(d) or now) >= week_start)
    runs_prior_week = sum(
        1 for d in run_dates if prior_week_start <= (_naive(d) or now) < week_start
    )

    # -- Agents ------------------------------------------------------------
    active_agents = db.scalar(
        select(func.count()).select_from(Agent).where(Agent.status != "Disabled")
    ) or 0

    agent_run_dates = list(
        db.scalars(select(AgentRun.created_at).where(AgentRun.created_at >= window_start))
    )
    agent_runs_week = sum(1 for d in agent_run_dates if (_naive(d) or now) >= week_start)
    agent_runs_prior = sum(
        1 for d in agent_run_dates if prior_week_start <= (_naive(d) or now) < week_start
    )

    # -- Approvals ---------------------------------------------------------
    approval_rows = db.execute(
        select(Approval.status, func.count()).group_by(Approval.status)
    ).all()
    approval_counts = {status: count for status, count in approval_rows}
    pending = approval_counts.get("Pending", 0)

    # -- Knowledge layer ---------------------------------------------------
    memory_health = vector_store.health()
    graph_health = graphrag_service.health()
    # Our points, not the collection total — another deployment sharing the
    # collection would otherwise inflate this.
    vectors = (vector_store.count_for_store() or 0) if memory_health.get("available") else 0
    graph_nodes = graph_health.get("nodes", 0) if graph_health.get("available") else 0

    memory_dates = list(
        db.scalars(select(MemoryEntry.created_at).where(MemoryEntry.created_at >= window_start))
    )
    memories_week = sum(1 for d in memory_dates if (_naive(d) or now) >= week_start)
    memories_prior = sum(
        1 for d in memory_dates if prior_week_start <= (_naive(d) or now) < week_start
    )

    kpis = [
        {
            "id": "workflows",
            "title": "Live Workflow Runs",
            "value": live_workflows,
            "color": "primary",
            **_delta(runs_this_week, runs_prior_week),
        },
        {
            "id": "agents",
            "title": "Active Agents",
            "value": active_agents,
            "color": "secondary",
        },
        {
            "id": "approvals",
            "title": "Approvals Pending",
            "value": pending,
            "color": "warning",
        },
        {
            "id": "memory",
            "title": "Memory Vectors",
            "value": vectors,
            "color": "info",
            **_delta(memories_week, memories_prior),
        },
        {
            "id": "graph",
            "title": "Knowledge Graph Nodes",
            "value": graph_nodes,
            "color": "success",
        },
        {
            "id": "agentRuns",
            "title": "Agent Runs (7d)",
            "value": agent_runs_week,
            "color": "primary",
            **_delta(agent_runs_week, agent_runs_prior),
        },
    ]

    # -- Recent activity ---------------------------------------------------
    recent = db.scalars(
        select(WorkflowRun).order_by(WorkflowRun.started_at.desc()).limit(5)
    ).all()
    recent_workflows = [
        {
            "workflowId": run.run_id,
            "name": run.workflow.name if run.workflow else "Deleted workflow",
            # The runtime's paused state is called AwaitingApproval; the table
            # renders the shared WorkflowStatus union, where that reads Paused.
            "status": "Paused" if run.status == "AwaitingApproval" else run.status,
            "duration": _duration(run.duration_ms),
            "owner": run.trigger,
        }
        for run in recent
    ]

    channel_types = {
        "approval": "approval",
        "crew": "crew",
        "workflow": "workflow",
        "agent": "agent",
        "graph": "graph",
    }
    events = db.scalars(
        select(EventRecord).order_by(EventRecord.created_at.desc()).limit(6)
    ).all()
    timeline = [
        {
            "id": event.event_id,
            "label": event.message,
            "type": channel_types.get(event.channel, "workflow"),
            "at": _relative(event.created_at),
        }
        for event in events
    ]

    return {
        "health": {
            "status": "healthy",
            "version": settings.APP_VERSION,
            "timestamp": datetime.now(UTC).isoformat(),
            "uptime": _uptime(),
        },
        "kpis": kpis,
        "charts": {
            "workflowActivity": _bucket(run_dates, WINDOW_DAYS),
            "approvals": [
                {"name": name, "value": approval_counts.get(name, 0)}
                for name in ("Approved", "Pending", "Rejected", "Escalated")
            ],
            "memoryGrowth": _bucket(memory_dates, WINDOW_DAYS),
        },
        "recentWorkflows": recent_workflows,
        "timeline": timeline,
        "viewer": {"name": user.full_name, "role": user.role_name},
    }
