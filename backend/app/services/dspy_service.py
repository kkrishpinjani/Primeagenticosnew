"""CRUD for the DSPy pillar's own domain objects — programs (+ their 1:1
signature) and datasets. Unlike CrewAI (which reuses pre-existing Crew/Agent/
Tool CRUD), nothing in this codebase modelled "a program with a typed
signature" before this sprint, so this service is genuinely new rather than a
thin wrapper — same shape as `dynamic_crew.py`'s CRUD half, though.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.dspy import DspyDataset, DspyProgram, DspySignature, public_id
from app.schemas.dspy import (
    DspyDatasetIn,
    DspyDatasetOut,
    DspyExample,
    DspyFieldSpec,
    DspyProgramIn,
    DspyProgramOut,
    DspySignatureOut,
)


def _program_not_found(program_id: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"DSPy program '{program_id}' was not found")


def _dataset_not_found(dataset_id: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"DSPy dataset '{dataset_id}' was not found")


class DspyService:
    # -------------------------------------------------------------- Programs
    def list_programs(self, db: Session) -> list[DspyProgram]:
        return list(db.scalars(select(DspyProgram).order_by(DspyProgram.created_at.desc())))

    def get(self, db: Session, program_id: str) -> DspyProgram:
        program = db.scalar(select(DspyProgram).where(DspyProgram.program_id == program_id))
        if not program:
            raise _program_not_found(program_id)
        return program

    def create(self, db: Session, data: DspyProgramIn) -> DspyProgram:
        program = DspyProgram(
            program_id=public_id("dspy"),
            name=data.name,
            description=data.description,
            module_type=data.moduleType,
            llm_provider=data.llmProvider,
            llm_model=data.llmModel,
            temperature=data.temperature,
            max_tokens=data.maxTokens,
            status="Ready",
        )
        db.add(program)
        db.flush()

        sig = data.signature
        program.signature = DspySignature(
            signature_id=public_id("sig"),
            program_pk=program.id,
            name=sig.name or data.name,
            instructions=sig.instructions,
            input_fields=[f.model_dump() for f in sig.inputFields],
            output_fields=[f.model_dump() for f in sig.outputFields],
        )
        db.commit()
        db.refresh(program)
        return program

    def update(self, db: Session, program_id: str, data: DspyProgramIn) -> DspyProgram:
        program = self.get(db, program_id)

        sig = data.signature
        new_input_fields = [f.model_dump() for f in sig.inputFields]
        new_output_fields = [f.model_dump() for f in sig.outputFields]
        structural_change = (
            program.module_type != data.moduleType
            or (program.signature is not None and program.signature.input_fields != new_input_fields)
            or (program.signature is not None and program.signature.output_fields != new_output_fields)
        )

        program.name = data.name
        program.description = data.description
        program.module_type = data.moduleType
        program.llm_provider = data.llmProvider
        program.llm_model = data.llmModel
        program.temperature = data.temperature
        program.max_tokens = data.maxTokens

        if program.signature is None:
            program.signature = DspySignature(signature_id=public_id("sig"), program_pk=program.id)
        program.signature.name = sig.name or data.name
        program.signature.instructions = sig.instructions
        program.signature.input_fields = new_input_fields
        program.signature.output_fields = new_output_fields

        # A structural change (module type or field shape) invalidates any
        # compiled few-shot state — the demos were bootstrapped against the
        # old signature/module shape and would no longer line up. A cosmetic
        # edit (description, LM, temperature, field descriptions) leaves a
        # compiled program compiled.
        if structural_change:
            program.compiled_state = None
            program.compiled_optimizer = None
            program.best_score = None
            program.version = 1

        db.commit()
        db.refresh(program)
        return program

    def delete(self, db: Session, program_id: str) -> None:
        db.delete(self.get(db, program_id))
        db.commit()

    # -------------------------------------------------------------- Datasets
    def list_datasets(self, db: Session) -> list[DspyDataset]:
        return list(db.scalars(select(DspyDataset).order_by(DspyDataset.created_at.desc())))

    def get_dataset(self, db: Session, dataset_id: str) -> DspyDataset:
        dataset = db.scalar(select(DspyDataset).where(DspyDataset.dataset_id == dataset_id))
        if not dataset:
            raise _dataset_not_found(dataset_id)
        return dataset

    def create_dataset(self, db: Session, data: DspyDatasetIn) -> DspyDataset:
        dataset = DspyDataset(
            dataset_id=public_id("dspyds"),
            name=data.name,
            description=data.description,
            kind=data.kind,
            examples=[e.model_dump() for e in data.examples],
        )
        db.add(dataset)
        db.commit()
        db.refresh(dataset)
        return dataset

    def update_dataset(self, db: Session, dataset_id: str, data: DspyDatasetIn) -> DspyDataset:
        dataset = self.get_dataset(db, dataset_id)
        dataset.name = data.name
        dataset.description = data.description
        dataset.kind = data.kind
        dataset.examples = [e.model_dump() for e in data.examples]
        db.commit()
        db.refresh(dataset)
        return dataset

    def delete_dataset(self, db: Session, dataset_id: str) -> None:
        db.delete(self.get_dataset(db, dataset_id))
        db.commit()

    # ------------------------------------------------------------- Shaping
    def signature_out(self, signature: DspySignature) -> DspySignatureOut:
        return DspySignatureOut(
            signatureId=signature.signature_id,
            programId=signature.program.program_id,
            name=signature.name,
            instructions=signature.instructions,
            inputFields=[DspyFieldSpec(**f) for f in signature.input_fields],
            outputFields=[DspyFieldSpec(**f) for f in signature.output_fields],
            createdAt=signature.created_at,
            updatedAt=signature.updated_at,
        )

    def program_out(self, program: DspyProgram) -> DspyProgramOut:
        return DspyProgramOut(
            programId=program.program_id,
            name=program.name,
            description=program.description,
            moduleType=program.module_type,
            llmProvider=program.llm_provider,
            llmModel=program.llm_model,
            temperature=program.temperature,
            maxTokens=program.max_tokens,
            status=program.status,
            version=program.version,
            compiledOptimizer=program.compiled_optimizer,
            bestScore=program.best_score,
            executions=program.executions,
            avgDurationMs=program.avg_duration_ms,
            successRate=program.success_rate,
            createdAt=program.created_at,
            updatedAt=program.updated_at,
            signature=self.signature_out(program.signature),
        )

    def dataset_out(self, dataset: DspyDataset) -> DspyDatasetOut:
        return DspyDatasetOut(
            datasetId=dataset.dataset_id,
            name=dataset.name,
            description=dataset.description,
            kind=dataset.kind,
            examples=[DspyExample(**e) for e in dataset.examples],
            exampleCount=dataset.example_count,
            createdAt=dataset.created_at,
            updatedAt=dataset.updated_at,
        )


dspy_service = DspyService()
