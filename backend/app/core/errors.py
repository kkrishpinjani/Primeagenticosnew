"""FastAPI-compatible exception, implemented on DRF.

The service layer raises `HTTPException(status_code=..., detail=...)` in 130
places. Rewriting every one of those call sites would be a large, purely
mechanical diff with real risk of changing a status code by accident, so the
exception itself is reimplemented instead and the call sites stay untouched.

Subclassing DRF's APIException means the default exception handler already
renders it as `{"detail": ...}` with the right status — byte-identical to what
FastAPI produced.

`status` is re-exported because DRF's constants carry the same names
(`HTTP_404_NOT_FOUND`, …), so `status.HTTP_*` keeps working unchanged.
"""

from typing import Any

from rest_framework import status  # noqa: F401 — re-exported for service imports
from rest_framework.exceptions import APIException


class HTTPException(APIException):
    def __init__(
        self,
        status_code: int,
        detail: Any = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        self.status_code = status_code
        self.detail = detail if detail is not None else "Error"
        # Accepted and carried for signature compatibility; DRF sets response
        # headers through the view, not the exception.
        self.headers = headers or {}

    def __str__(self) -> str:
        return str(self.detail)
