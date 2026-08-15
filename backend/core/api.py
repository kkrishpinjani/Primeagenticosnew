"""Helpers for views that reuse the Pydantic schemas.

The response contract is defined by the schemas in `app/schemas/`, and those are
reused rather than re-expressed as DRF serializers. Re-deriving 100+ response
shapes by hand is exactly where a migration silently changes a field name, and
the frontend types are generated against these.
"""

from typing import Any, TypeVar

from pydantic import BaseModel, ValidationError
from rest_framework import status
from rest_framework.exceptions import ValidationError as DRFValidationError

T = TypeVar("T", bound=BaseModel)


def dump(schema: type[BaseModel], obj: Any) -> dict:
    """Serialise an ORM object (or dict) through a Pydantic schema."""
    return schema.model_validate(obj).model_dump(mode="json")


def dump_many(schema: type[BaseModel], objs: Any) -> list[dict]:
    return [dump(schema, o) for o in objs]


def parse(schema: type[T], request) -> T:
    """Validate a request body, answering 422 exactly as FastAPI did.

    A 400 here would be wrong: the frontend's error handling distinguishes a
    validation failure from a rejected request.
    """
    try:
        return schema.model_validate(request.data or {})
    except ValidationError as exc:
        raise UnprocessableEntity(exc.errors()) from None


class UnprocessableEntity(DRFValidationError):
    status_code = status.HTTP_422_UNPROCESSABLE_ENTITY

    def __init__(self, errors: Any) -> None:
        # FastAPI's shape: {"detail": [ {loc, msg, type}, ... ]}
        self.detail = {"detail": _jsonable(errors)}


def _jsonable(errors: Any) -> Any:
    """Pydantic error dicts can carry exception objects, which JSON cannot."""
    if isinstance(errors, list):
        return [_jsonable(e) for e in errors]
    if isinstance(errors, dict):
        return {k: _jsonable(v) for k, v in errors.items() if k != "ctx"}
    if isinstance(errors, (str, int, float, bool)) or errors is None:
        return errors
    return str(errors)
