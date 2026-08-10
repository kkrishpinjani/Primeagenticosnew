"""Dynamic crew endpoints."""

from fastapi import APIRouter, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.agent import (
    CrewCreate,
    CrewExecutionResult,
    CrewListResponse,
    CrewOut,
    CrewUpdate,
)
from app.services.dynamic_crew import dynamic_crew

router = APIRouter(prefix="/crew", tags=["Dynamic Crew"])


@router.get("", response_model=CrewListResponse, summary="List crews")
def list_crews(db: DbSession, user: CurrentUser) -> CrewListResponse:
    return CrewListResponse(
        crews=[dynamic_crew.to_out(c) for c in dynamic_crew.list_crews(db)]
    )


@router.post("", response_model=CrewOut, status_code=status.HTTP_201_CREATED,
             summary="Create a crew")
def create_crew(payload: CrewCreate, db: DbSession, user: CurrentUser) -> CrewOut:
    return dynamic_crew.to_out(dynamic_crew.create(db, payload))


@router.get("/{crew_id}", response_model=CrewOut, summary="Get one crew")
def get_crew(crew_id: str, db: DbSession, user: CurrentUser) -> CrewOut:
    return dynamic_crew.to_out(dynamic_crew.get(db, crew_id))


@router.put("/{crew_id}", response_model=CrewOut, summary="Update a crew")
def update_crew(
    crew_id: str, payload: CrewUpdate, db: DbSession, user: CurrentUser
) -> CrewOut:
    return dynamic_crew.to_out(dynamic_crew.update(db, crew_id, payload))


@router.delete("/{crew_id}", status_code=status.HTTP_204_NO_CONTENT,
               summary="Delete a crew")
def delete_crew(crew_id: str, db: DbSession, user: CurrentUser) -> None:
    dynamic_crew.delete(db, crew_id)


@router.post("/{crew_id}/execute", response_model=CrewExecutionResult,
             summary="Run a crew")
def execute_crew(
    crew_id: str, body: dict, db: DbSession, user: CurrentUser
) -> CrewExecutionResult:
    brief = body.get("brief") or "Execute the assigned objective."
    return dynamic_crew.execute(db, crew_id, brief)


@router.post("/{crew_id}/pause", response_model=CrewOut, summary="Pause a crew")
def pause_crew(crew_id: str, db: DbSession, user: CurrentUser) -> CrewOut:
    return dynamic_crew.to_out(dynamic_crew.set_status(db, crew_id, "Paused"))


@router.post("/{crew_id}/stop", response_model=CrewOut, summary="Stop a crew")
def stop_crew(crew_id: str, db: DbSession, user: CurrentUser) -> CrewOut:
    return dynamic_crew.to_out(dynamic_crew.set_status(db, crew_id, "Idle"))
