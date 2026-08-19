"""Agent cost analytics (Sprint 13) — aggregated live per agent from real
`agent.AgentRun` rows. `AgentRun` has no cost column (an agent's underlying
model calls are the same local Ollama endpoints everything else in this
platform uses, at genuine $0 cost), so `totalCost` is honestly `0.0` here —
not a placeholder, a real reflection of local-only execution.
"""

from __future__ import annotations

from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Agent, AgentRun


class AgentCostService:
    def costs(self, db: Session) -> list[dict]:
        agents = {a.id: a for a in db.scalars(select(Agent))}

        buckets: dict[int, dict] = defaultdict(
            lambda: {"requests": 0, "tokens": 0, "durationSum": 0}
        )
        for run in db.scalars(select(AgentRun)):
            b = buckets[run.agent_pk]
            b["requests"] += 1
            b["tokens"] += run.tokens_used
            b["durationSum"] += run.duration_ms

        results = []
        for agent_pk, b in buckets.items():
            agent = agents.get(agent_pk)
            if not agent or b["requests"] == 0:
                continue
            results.append(
                {
                    "agentId": agent.agent_id,
                    "agentName": agent.name,
                    "requests": b["requests"],
                    "totalCost": 0.0,
                    "averageLatencyMs": round(b["durationSum"] / b["requests"]),
                    "averageTokens": round(b["tokens"] / b["requests"]),
                }
            )
        results.sort(key=lambda r: r["requests"], reverse=True)
        return results


agent_cost_service = AgentCostService()
