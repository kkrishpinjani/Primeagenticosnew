"""Agent lifecycle: create, update, clone, enable/disable, execute.

Execution is a real LLM tool-use loop. The agent's stored system prompt, model
and temperature are sent to the configured provider; the tools attached to the
agent are offered as callable functions; whatever the model asks for is actually
executed and fed back, until it produces a final answer or hits the iteration
cap. Token counts and durations come from the provider, not from a formula.
"""

import json
import logging
import time

from app.core.errors import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.agent import Agent, AgentRun, public_id
from app.schemas.agent import (
    AgentCreate,
    AgentExecutionRequest,
    AgentExecutionResult,
    AgentUpdate,
    ToolCallTrace,
)
from app.services.llm import llm_service
from app.services.tool_loader import tool_loader
from app.services.tools import registry as tool_registry

log = logging.getLogger(__name__)


def _not_found(agent_id: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Agent '{agent_id}' was not found",
    )


class AgentFactory:
    # ---------------------------------------------------------------- CRUD
    def list_agents(self, db: Session) -> list[Agent]:
        return list(db.scalars(select(Agent).order_by(Agent.created_at.desc())))

    def get(self, db: Session, agent_id: str) -> Agent:
        agent = db.scalar(select(Agent).where(Agent.agent_id == agent_id))
        if not agent:
            raise _not_found(agent_id)
        return agent

    def create(self, db: Session, data: AgentCreate) -> Agent:
        agent = Agent(
            agent_id=public_id("agt"),
            name=data.name,
            description=data.description,
            role=data.role,
            llm_provider=data.llmProvider,
            llm_model=data.llmModel,
            temperature=data.temperature,
            max_tokens=data.maxTokens,
            system_prompt=data.systemPrompt,
            engine=data.engine,
            memory_enabled=data.memoryEnabled,
            graphrag_enabled=data.graphragEnabled,
            status="Ready",
        )
        agent.tools = tool_loader.get_many(db, data.toolIds)
        db.add(agent)
        db.commit()
        db.refresh(agent)
        return agent

    def update(self, db: Session, agent_id: str, data: AgentUpdate) -> Agent:
        agent = self.get(db, agent_id)
        agent.name = data.name
        agent.description = data.description
        agent.role = data.role
        agent.llm_provider = data.llmProvider
        agent.llm_model = data.llmModel
        agent.temperature = data.temperature
        agent.max_tokens = data.maxTokens
        agent.system_prompt = data.systemPrompt
        agent.engine = data.engine
        agent.memory_enabled = data.memoryEnabled
        agent.graphrag_enabled = data.graphragEnabled
        agent.tools = tool_loader.get_many(db, data.toolIds)
        db.commit()
        db.refresh(agent)
        return agent

    def delete(self, db: Session, agent_id: str) -> None:
        db.delete(self.get(db, agent_id))
        db.commit()

    def clone(self, db: Session, agent_id: str, new_name: str | None = None) -> Agent:
        source = self.get(db, agent_id)
        clone = Agent(
            agent_id=public_id("agt"),
            name=new_name or f"{source.name} (copy)",
            description=source.description,
            role=source.role,
            llm_provider=source.llm_provider,
            llm_model=source.llm_model,
            temperature=source.temperature,
            max_tokens=source.max_tokens,
            system_prompt=source.system_prompt,
            engine=source.engine,
            memory_enabled=source.memory_enabled,
            graphrag_enabled=source.graphrag_enabled,
            status="Ready",
        )
        # Copy the tool attachments, not the run history or usage stats.
        clone.tools = list(source.tools)
        db.add(clone)
        db.commit()
        db.refresh(clone)
        return clone

    def set_enabled(self, db: Session, agent_id: str, enabled: bool) -> Agent:
        agent = self.get(db, agent_id)
        agent.status = "Ready" if enabled else "Disabled"
        db.commit()
        db.refresh(agent)
        return agent

    # ----------------------------------------------------------- Execution
    def _system_prompt(self, agent: Agent) -> str:
        """The agent's own prompt, plus the operating context it needs."""
        parts = [
            agent.system_prompt.strip()
            or f"You are {agent.name}, an autonomous {agent.role}.",
            "",
            f"Your role: {agent.role}.",
        ]
        if agent.tools:
            parts.append(
                "You have tools available. Call a tool when it genuinely helps; "
                "do not invent results you could look up. When you have enough "
                "information, give your final answer in plain prose."
            )
        else:
            parts.append("You have no tools. Answer directly from your own knowledge.")
        if agent.memory_enabled:
            parts.append("Relevant prior context may be supplied to you; use it when present.")
        return "\n".join(parts)

    # Enough to ground an answer without crowding out the question itself.
    RECALL_LIMIT = 4

    def _recall(self, db: Session, query: str) -> str:
        """Retrieve the memories most relevant to this request.

        `memory_enabled` previously only changed a sentence in the system
        prompt — nothing ever supplied the context that sentence promised, so
        an agent could only reach memory if the model chose to call the Vector
        Search tool. Smaller models frequently do not, and the agent then
        answers from general knowledge while the stored policy sits unused.

        Hybrid search because the useful hits are things like 'Net 30',
        'clause 7.2' and 'FIN-014' — exact tokens a pure vector search blurs.
        """
        # Imported here, as the engines are: memory_service pulls in the vector
        # store and embedding client, which should not load for an agent that
        # never recalls.
        from app.services.memory_service import memory_service

        try:
            hits = memory_service.search(db, query, limit=self.RECALL_LIMIT, hybrid=True)
        except Exception:  # noqa: BLE001 - recall is an enhancement, never fatal
            log.warning("Memory recall failed; continuing without context", exc_info=True)
            return ""

        lines = [
            f"- {(hit['entry'].content or '').strip()}"
            for hit in hits
            if (hit.get("entry") is not None and (hit["entry"].content or "").strip())
        ]
        if not lines:
            return ""

        # The instruction is this blunt on purpose. A softer "treat as
        # authoritative" was not enough: asked for "our standard liability cap"
        # with a retrieved line reading "the standard position is 125%", both
        # models still answered 100% — the textbook figure — because a general
        # commercial prior outweighed the context. Naming that failure directly
        # is what stops it.
        return (
            "ORGANISATION MEMORY — retrieved for this request.\n"
            "This is the only valid source for internal policy figures, "
            "thresholds, standard positions and clause terms. When the question "
            "asks about 'our' policy, standard, position or threshold, quote the "
            "number exactly as written below. Do NOT substitute a figure from "
            "general commercial knowledge even if it looks more typical — if the "
            "context says 125%, the answer is 125%, not 100%. If the context "
            "does not cover the question, say so instead of guessing.\n\n"
            + "\n".join(lines)
        )

    def _persist_run(
        self,
        db: Session,
        agent: Agent,
        request: AgentExecutionRequest,
        outcome,
        *,
        triggered_by: str | None = None,
    ) -> AgentExecutionResult:
        """Record a run and fold it into the agent's stats.

        Shared by every engine so history and rolling averages are identical
        regardless of which runtime produced the answer.
        """
        run = AgentRun(
            run_id=public_id("run"),
            agent_pk=agent.id,
            input=request.input,
            output=outcome.output,
            success=outcome.success,
            duration_ms=outcome.durationMs,
            tool_calls=outcome.toolCalls,
            tokens_used=outcome.tokensUsed,
            # LangChain/DeepAgents do not report the prompt/completion split.
            triggered_by=triggered_by,
        )
        db.add(run)

        prior = agent.executions
        agent.avg_duration_ms = int(
            (agent.avg_duration_ms * prior + outcome.durationMs) / (prior + 1)
        )
        agent.success_rate = round(
            (agent.success_rate * prior + (100.0 if outcome.success else 0.0)) / (prior + 1), 1
        )
        agent.executions = prior + 1
        agent.status = "Ready" if outcome.success else "Failed"
        db.commit()

        outcome.runId = run.run_id
        return outcome

    def _offered_tools(self, agent: Agent) -> tuple[list[dict], dict[str, str]]:
        """Function schemas for the model, plus key â†’ catalogue-name mapping."""
        schemas: list[dict] = []
        by_key: dict[str, str] = {}
        for tool in agent.tools:
            if tool.status != "Loaded":
                continue  # a disabled tool is not offered to the model
            schema = tool_registry.tool_schema(tool.name)
            if schema:
                schemas.append(schema)
                by_key[schema["function"]["name"]] = tool.name
        return schemas, by_key

    def execute(
        self,
        db: Session,
        agent_id: str,
        request: AgentExecutionRequest,
        *,
        triggered_by: str | None = None,
    ) -> AgentExecutionResult:
        """
        `triggered_by` names the caller that spawned this run — e.g.
        `"workflow:<run_id>"` or `"crew:<crew_id>"` — so the Observability
        Center can fold it into the parent's trace instead of double-counting
        it as a standalone one. Left `None` for a direct Agent Studio run.
        """
        agent = self.get(db, agent_id)

        if agent.status == "Disabled":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Agent '{agent.name}' is disabled. Enable it before running.",
            )

        started = time.perf_counter()
        agent.status = "Running"
        db.commit()

        model = llm_service.resolve_model(agent.llm_model)

        # LangChain / DeepAgents own their own reasoning loop; hand off and
        # persist the result through the same path as the native engine.
        if agent.engine in ("langchain", "deepagents"):
            from app.services import langchain_agents

            outcome = langchain_agents.execute(
                db, agent, request.input, agent.engine, model, self._system_prompt(agent)
            )
            return self._persist_run(db, agent, request, outcome, triggered_by=triggered_by)

        schemas, by_key = self._offered_tools(agent)

        messages: list[dict] = [
            {"role": "system", "content": self._system_prompt(agent)},
        ]

        # The request may override the agent's own setting for a single run.
        use_memory = agent.memory_enabled if request.memory is None else request.memory
        if use_memory:
            context = self._recall(db, request.input)
            if context:
                messages.append({"role": "system", "content": context})

        messages.append({"role": "user", "content": request.input})

        trace: list[ToolCallTrace] = []
        prompt_tokens = completion_tokens = 0
        output = ""
        success = True
        error: str | None = None

        try:
            # Tool-use loop: the model may call tools repeatedly before answering.
            for _ in range(settings.LLM_MAX_TOOL_ITERATIONS):
                result = llm_service.chat(
                    model=model,
                    messages=messages,
                    tools=schemas or None,
                    temperature=agent.temperature,
                    max_tokens=agent.max_tokens,
                )
                prompt_tokens += result.prompt_tokens
                completion_tokens += result.completion_tokens

                if not result.tool_calls:
                    output = result.content.strip()
                    break

                # Record the assistant turn that requested the calls.
                messages.append(
                    {
                        "role": "assistant",
                        "content": result.content,
                        "tool_calls": [
                            {
                                "function": {
                                    "name": call.name,
                                    "arguments": call.arguments,
                                }
                            }
                            for call in result.tool_calls
                        ],
                    }
                )

                for call in result.tool_calls:
                    tool_name = by_key.get(call.name)
                    if not tool_name:
                        messages.append(
                            {
                                "role": "tool",
                                "content": f"Error: '{call.name}' is not one of your tools.",
                            }
                        )
                        continue

                    outcome = tool_registry.run_tool(tool_name, call.arguments, db)
                    tool_loader.record_invocation(db, tool_name, outcome.duration_ms)

                    trace.append(
                        ToolCallTrace(
                            tool=tool_name,
                            durationMs=outcome.duration_ms,
                            status="ok" if outcome.success else "error",
                        )
                    )
                    messages.append(
                        {
                            "role": "tool",
                            "content": json.dumps(outcome.output, default=str)[:4000]
                            if outcome.success
                            else f"Error: {outcome.error}",
                        }
                    )
            else:
                # Loop exhausted without a final answer.
                output = (
                    result.content.strip()
                    or "Stopped after the maximum number of tool iterations "
                    "without reaching a final answer."
                )
                error = "Tool iteration limit reached"
                success = False

            if not output:
                output = "The model returned an empty response."
                success = False
                error = error or "Empty model response"

        except HTTPException as exc:
            # Provider unavailable â€” report it honestly rather than inventing output.
            output = ""
            success = False
            error = str(exc.detail)
        except Exception as exc:  # noqa: BLE001 - surfaced to the caller as a failed run
            output = ""
            success = False
            error = str(exc)

        if any(t.status == "error" for t in trace) and success:
            # The model still answered, but note the degraded path.
            error = "One or more tool calls failed"

        duration = int((time.perf_counter() - started) * 1000)
        tokens = prompt_tokens + completion_tokens

        run = AgentRun(
            run_id=public_id("run"),
            agent_pk=agent.id,
            input=request.input,
            output=output,
            success=success,
            duration_ms=duration,
            tool_calls=len(trace),
            tokens_used=tokens,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            error=error,
            triggered_by=triggered_by,
        )
        db.add(run)

        # Fold this run into the agent's rolling stats.
        prior = agent.executions
        agent.avg_duration_ms = int((agent.avg_duration_ms * prior + duration) / (prior + 1))
        agent.success_rate = round(
            (agent.success_rate * prior + (100.0 if success else 0.0)) / (prior + 1), 1
        )
        agent.executions = prior + 1
        agent.status = "Ready" if success else "Failed"
        db.commit()

        return AgentExecutionResult(
            runId=run.run_id,
            success=success,
            output=output,
            durationMs=duration,
            toolCalls=len(trace),
            tokensUsed=tokens,
            trace=trace,
            error=error,
        )

    def runs(self, db: Session, agent_id: str, limit: int = 20) -> list[AgentRun]:
        agent = self.get(db, agent_id)
        return list(
            db.scalars(
                select(AgentRun)
                .where(AgentRun.agent_pk == agent.id)
                .order_by(AgentRun.created_at.desc())
                .limit(limit)
            )
        )

    # --------------------------------------------------------------- Tools
    def attach_tool(self, db: Session, agent_id: str, tool_id: str) -> Agent:
        agent = self.get(db, agent_id)
        tool = tool_loader.get(db, tool_id)
        if not tool:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Tool '{tool_id}' was not found",
            )
        if tool not in agent.tools:
            agent.tools.append(tool)
            db.commit()
            db.refresh(agent)
        return agent

    def detach_tool(self, db: Session, agent_id: str, tool_id: str) -> Agent:
        agent = self.get(db, agent_id)
        agent.tools = [t for t in agent.tools if t.tool_id != tool_id]
        db.commit()
        db.refresh(agent)
        return agent


agent_factory = AgentFactory()
