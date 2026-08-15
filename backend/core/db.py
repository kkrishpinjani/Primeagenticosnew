"""Bridge between DRF's request cycle and the service layer's SQLAlchemy session.

The ported services take a SQLAlchemy `Session` as their first argument, which
FastAPI supplied through `Depends(get_db)`. Django has no dependency injector,
so the same guarantee — one session per request, always closed — is provided
here instead.

Two ORMs are pointed at one database on purpose, and only for the length of the
migration: Django's ORM backs the admin and any new code, while the services
keep the SQLAlchemy queries they were written against. Rewriting 190 query sites
in the same change that moves the HTTP layer would make a regression impossible
to attribute to either half.
"""

from collections.abc import Callable
from contextlib import contextmanager
from functools import wraps
from typing import Any

from rest_framework.views import APIView

from app.db.session import SessionLocal


@contextmanager
def session_scope():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def with_db(view_func: Callable) -> Callable:
    """Pass a session as the first argument after `request` to a function view."""

    @wraps(view_func)
    def wrapper(request, *args: Any, **kwargs: Any):
        with session_scope() as db:
            return view_func(request, db, *args, **kwargs)

    return wrapper


class ServiceView(APIView):
    """APIView whose handlers can use `self.db`.

    The session is opened lazily — a request rejected by authentication never
    touches the database — and closed when the request ends, whatever happened
    during it.

    Closing is done in `dispatch`'s `finally`, not only in `finalize_response`.
    DRF converts an `APIException` into a response and does reach
    `finalize_response`, but anything else — an OperationalError from a missing
    table, a bug in a service — propagates past DRF to Django's own handler, and
    `finalize_response` never runs. Each such request then leaks its connection.
    Fifteen of them exhaust the pool, and every subsequent request blocks for
    `pool_timeout` seconds before failing: an outage whose cause looks nothing
    like the error that started it.

    `finalize_response` still closes too, because subclasses that return a plain
    `HttpResponse` (the CSV export, the OAuth callback page) override it and
    bypass DRF's renderer path. Closing twice is a no-op; not closing is not.
    """

    _db = None

    @property
    def db(self):
        if self._db is None:
            self._db = SessionLocal()
        return self._db

    def _close_db(self) -> None:
        if self._db is not None:
            try:
                self._db.close()
            finally:
                self._db = None

    def dispatch(self, request, *args, **kwargs):
        try:
            return super().dispatch(request, *args, **kwargs)
        finally:
            self._close_db()

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        self._close_db()
        return response
