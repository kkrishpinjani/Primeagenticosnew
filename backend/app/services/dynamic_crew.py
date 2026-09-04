"""Crew composition and multi-agent execution.

Execution strategy follows `execution_order`:
  sequential   â€” members run in position order, each seeing the prior output
  hierarchical â€” the manager plans, delegates to each member, then synthesises
  parallel     â€” members run independently against the same brief
"""

from app.core.errors import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Agent, Crew, CrewMember, CrewTask, public_id
from app.schemas.agent import (
    AgentExecutionRequest,
    CrewCreate,
    CrewExecutionResult,
    CrewMemberOut,
    CrewOut,
    CrewStepResult,
    CrewTaskIn,
    CrewTaskOut,
    CrewUpdate,
)
from app.services.agent_factory import agent_factory


def _not_found(crew_id: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Crew '{crew_id}' was not found",
    )


def _task_not_found(task_id: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Task '{task_id}' was not found",
    )


class DynamicCrew:
    # ---------------------------------------------------------------- CRUD
    def list_crews(self, db: Session) -> list[Crew]:
        return list(db.scalars(select(Crew).order_by(Crew.created_at.desc())))

    def get(self, db: Session, crew_id: str) -> Crew:
        crew = db.scalar(select(Crew).where(Crew.crew_id == crew_id))
        if not crew:
            raise _not_found(crew_id)
        return crew

    def _resolve_agent(self, db: Session, agent_id: str) -> Agent:
        agent = db.scalar(select(Agent).where(Agent.agent_id == agent_id))
        if not agent:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Agent '{agent_id}' was not found",
            )
        return agent

    def _apply(self, db: Session, crew: Crew, data: CrewCreate | CrewUpdate) -> None:
        crew.name = data.name
        crew.description = data.description
        crew.execution_order = data.executionOrder
        crew.engine = data.engine
        crew.shared_memory = data.sharedMemory
        crew.workflow_binding = data.workflowBinding
        crew.manager_pk = (
            self._resolve_agent(db, data.managerAgentId).id if data.managerAgentId else None
        )

        crew.members.clear()
        db.flush()
        for position, member in enumerate(data.members):
            crew.members.append(
                CrewMember(
                    agent_pk=self._resolve_agent(db, member.agentId).id,
                    role=member.role,
                    position=position,
                )
            )

    def create(self, db: Session, data: CrewCreate) -> Crew:
        crew = Crew(crew_id=public_id("crew"), name=data.name)
        db.add(crew)
        self._apply(db, crew, data)
        db.commit()
        db.refresh(crew)
        return crew

    def update(self, db: Session, crew_id: str, data: CrewUpdate) -> Crew:
        crew = self.get(db, crew_id)
        self._apply(db, crew, data)
        db.commit()
        db.refresh(crew)
        return crew

    def delete(self, db: Session, crew_id: str) -> None:
        db.delete(self.get(db, crew_id))
        db.commit()

    def set_status(self, db: Session, crew_id: str, new_status: str) -> Crew:
        crew = self.get(db, crew_id)
        crew.status = new_status
        db.commit()
        db.refresh(crew)
        return crew

    # ------------------------------------------------------------ Serialise
    def to_out(self, crew: Crew) -> CrewOut:
        return CrewOut(
            crewId=crew.crew_id,
            name=crew.name,
            description=crew.description,
            managerAgentId=crew.manager.agent_id if crew.manager else None,
            managerName=crew.manager.name if crew.manager else None,
            executionOrder=crew.execution_order,
            engine=crew.engine,
            sharedMemory=crew.shared_memory,
            workflowBinding=crew.workflow_binding,
            status=crew.status,
            executions=crew.executions,
            members=[
                CrewMemberOut(
                    agentId=m.agent.agent_id,
                    name=m.agent.name,
                    role=m.role,
                    status=m.agent.status,
                    position=m.position,
                )
                for m in crew.members
            ],
            createdAt=crew.created_at,
            updatedAt=crew.updated_at,
        )

    # --------------------------------------------------------------- Tasks
    def list_tasks(self, db: Session, crew_id: str) -> list[CrewTask]:
        crew = self.get(db, crew_id)
        return list(crew.tasks)

    def get_task(self, db: Session, task_id: str) -> CrewTask:
        task = db.scalar(select(CrewTask).where(CrewTask.task_id == task_id))
        if not task:
            raise _task_not_found(task_id)
        return task

    def create_task(self, db: Session, crew_id: str, data: CrewTaskIn) -> CrewTask:
        crew = self.get(db, crew_id)
        task = CrewTask(
            task_id=public_id("task"),
            crew_pk=crew.id,
            agent_pk=self._resolve_agent(db, data.agentId).id if data.agentId else None,
            name=data.name,
            description=data.description,
            expected_output=data.expectedOutput,
            position=data.position,
        )
        db.add(task)
        db.commit()
        db.refresh(task)
        return task

    def update_task(self, db: Session, task_id: str, data: CrewTaskIn) -> CrewTask:
        task = self.get_task(db, task_id)
        task.agent_pk = self._resolve_agent(db, data.agentId).id if data.agentId else None
        task.name = data.name
        task.description = data.description
        task.expected_output = data.expectedOutput
        task.position = data.position
        db.commit()
        db.refresh(task)
        return task

    def delete_task(self, db: Session, task_id: str) -> None:
        db.delete(self.get_task(db, task_id))
        db.commit()

    def task_out(self, task: CrewTask) -> CrewTaskOut:
        return CrewTaskOut(
            taskId=task.task_id,
            crewId=task.crew.crew_id,
            name=task.name,
            agentId=task.agent.agent_id if task.agent else None,
            agentName=task.agent.name if task.agent else None,
            description=task.description,
            expectedOutput=task.expected_output,
            position=task.position,
            createdAt=task.created_at,
            updatedAt=task.updated_at,
        )

    # ----------------------------------------------------------- Execution
    def execute(self, db: Session, crew_id: str, brief: str) -> CrewExecutionResult:
        crew = self.get(db, crew_id)

        if not crew.members:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Add at least one member before running this crew",
            )

        if crew.engine == "crewai":
            # Real CrewAI, in its own process. Imported here rather than at
            # module scope to keep the sidecar out of the import graph when it
            # is not installed.
            from app.services.crewai_engine import crewai_engine

            return crewai_engine.execute(db, crew, brief)

        crew.status = "Running"
        db.commit()

        steps: list[CrewStepResult] = []
        total = 0
        carried = brief
        # Optional per-member task template (see CrewTask's docstring). Absent
        # for any member that has none, in which case the prompt below is
        # built exactly as it always was.
        tasks_by_agent = {t.agent_pk: t for t in crew.tasks if t.agent_pk}

        try:
            for member in crew.members:
                agent = member.agent
                task = tasks_by_agent.get(agent.id)

                if crew.execution_order == "sequential":
                    prompt = carried
                elif crew.execution_order == "hierarchical":
                    manager = crew.manager.name if crew.manager else "the manager"
                    prompt = f"[Delegated by {manager}] {brief} â€” your role: {member.role}"
                else:  # parallel â€” every member sees the original brief
                    prompt = f"{brief} â€” your role: {member.role}"

                if task and task.description:
                    prompt = f"{task.description}\n\n{prompt}"
                if task and task.expected_output:
                    prompt = f"{prompt}\n\nExpected output: {task.expected_output}"

                try:
                    result = agent_factory.execute(
                        db,
                        agent.agent_id,
                        AgentExecutionRequest(input=prompt),
                        triggered_by=f"crew:{crew.crew_id}",
                    )
                except HTTPException as exc:
                    # A member that cannot run (disabled, missing) is a failed STEP,
                    # not a failed crew. Record why and keep going, so the operator
                    # sees which member blocked the run instead of one opaque error.
                    steps.append(
                        CrewStepResult(
                            agentId=agent.agent_id,
                            agentName=agent.name,
                            role=member.role,
                            output=f"Step skipped â€” {exc.detail}",
                            durationMs=0,
                            toolCalls=0,
                            success=False,
                        )
                    )
                    continue

                steps.append(
                    CrewStepResult(
                        agentId=agent.agent_id,
                        agentName=agent.name,
                        role=member.role,
                        output=result.output,
                        durationMs=result.durationMs,
                        toolCalls=result.toolCalls,
                        success=result.success,
                    )
                )

                # Parallel members are independent; the others chain forward.
                if crew.execution_order == "sequential" and result.success:
                    carried = f"{brief}\n\nPrior step ({agent.name}):\n{result.output[:400]}"

                total += result.durationMs

            success = all(s.success for s in steps)
            crew.status = "Idle" if success else "Failed"
            crew.executions += 1
            db.commit()

        except HTTPException:
            crew.status = "Failed"
            db.commit()
            raise

        tool_calls = sum(s.toolCalls for s in steps)
        summary = (
            f"{crew.name} ran {len(steps)} agent(s) in {crew.execution_order} mode, "
            f"making {tool_calls} tool call(s) in {total} ms. "
            f"{'All steps succeeded.' if success else 'One or more steps failed.'}"
        )

        return CrewExecutionResult(
            crewId=crew.crew_id,
            success=success,
            totalDurationMs=total,
            steps=steps,
            summary=summary,
        )


dynamic_crew = DynamicCrew()
