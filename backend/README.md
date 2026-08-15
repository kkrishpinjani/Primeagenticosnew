# PrimeAgenticOS — backend

Django 5.1 · Django REST Framework 3.15 · Channels 4.2 · SQLAlchemy 2.0 · MySQL 8

There is no FastAPI and no uvicorn in this project. Django serves every request,
including the WebSocket event feed.

## Run

```powershell
cd backend
.venv\Scripts\activate
python manage.py syncschema         # after any pull that added a model
python manage.py runserver          # binds 127.0.0.1:8000
```

**`syncschema` is not optional after pulling a branch that added a model.**
SQLAlchemy owns the application schema — every model in `core/models.py` is
`managed=False`, so `migrate` creates only Django's own contrib tables.
`docker-entrypoint.sh` runs this step on container boot, but `runserver` does
not, and a missing table turns every route that touches it into a 500. Run
`python manage.py syncschema --check` to see what is missing without changing
anything; the command is additive only and never drops or retypes a column, so
it is safe to run repeatedly.

Demo rows are separate: `python -m app.db.seed` loads them, and re-seeding is
idempotent.

`runserver` takes no address: `HOST`/`PORT` in `config/settings.py` are applied
by `manage.py` when none is given. The frontend's `NEXT_PUBLIC_API_BASE_URL` and
`CORS_ORIGINS` both hard-code port 8000, so a server that drifts to another port
breaks the UI silently. Override for a single run with
`python manage.py runserver 127.0.0.1:8001`.

| URL | What |
|---|---|
| http://localhost:8000/api/v1/health | Liveness probe |
| http://localhost:8000/django-admin/ | Django admin over all 26 tables |
| ws://localhost:8000/api/v1/ws/events | Live metrics + event feed |

Django admin lives at `/django-admin/`, not `/admin/`, because the API already
owns `/api/v1/admin/*`.

```powershell
python manage.py test          # or: python -m pytest
python manage.py check
```

## Layout

```
backend/
├── config/         Django project: settings, urls, asgi
│   ├── settings.py     env-driven; parses DATABASE_URL into DATABASES
│   ├── urls.py         every /api/v1 route, order-sensitive
│   └── asgi.py         HTTP → Django, /ws/events → Channels
├── core/           The Django app
│   ├── views/          one module per endpoint group
│   ├── models.py       Django ORM over the existing tables (unmanaged)
│   ├── authentication.py   JWT auth → SQLAlchemy User
│   ├── permissions.py  IsAuthenticated / IsAdmin
│   ├── db.py           SQLAlchemy session per request
│   ├── api.py          Pydantic ↔ DRF helpers
│   ├── consumers.py    WebSocket event feed
│   └── admin.py        admin registrations
├── app/            Service layer (agent factory, engines, tools, clients)
│   ├── services/       ~6,700 lines of business logic
│   ├── schemas/        Pydantic response contracts
│   ├── models/         SQLAlchemy models
│   └── core/           config, security, errors
├── crewai_runner/  CrewAI sidecar entrypoint
└── tests/          200 tests
```

## Two ORMs, on purpose

Django's ORM (`core/models.py`) and SQLAlchemy (`app/models/`) both map the same
MySQL tables.

Django owns the admin and is available to new code. The service layer kept its
SQLAlchemy queries: moving the HTTP layer and rewriting 190 query sites in one
change would make any regression impossible to attribute to either half.
Migrating the services to the Django ORM is a separate, incremental job.

**Every Django model is `managed = False`.** The tables already exist and hold
real data, so `migrate` will never CREATE, ALTER or DROP them — it only creates
Django's own `django_*` and `auth_*` tables.

Two mappings differ from raw `inspectdb` output and matter:

- `tinyint(1)` → `BooleanField`, so the JSON carries real booleans.
- `agent_tools` → a `ManyToManyField` on `Agent`. It is a pure join table with a
  composite `(agent_id, tool_id)` PK; `inspectdb` can only take the first column
  of a composite key and emitted a `OneToOneField`, which would have capped each
  agent at one tool.

`USE_TZ = False` because the columns are naive-UTC `DATETIME` and SQLAlchemy
reads and writes them naive. With `USE_TZ = True` Django labels every value
aware and serialises a `Z` suffix the frontend has never received.

## The response contract

Responses are serialised by the **Pydantic schemas in `app/schemas/`**, not by
DRF serializers. `core/api.py` provides `dump()` / `parse()` around them.

This is deliberate: the frontend's TypeScript types were written against these
schemas, and re-expressing 100+ response shapes as DRF serializers by hand is
exactly where a migration silently renames a field. Reusing them is why the
ported responses are byte-identical to what the previous stack returned.

Ordering is part of that contract, not an implementation detail — agents sort by
`created_at desc`, tools by `(category, name)`, workflows by `updated_at desc`.
The UI renders in list order.

## Errors

The service layer raises `HTTPException(status_code=…, detail=…)` in 130 places.
`app/core/errors.py` implements that name on top of DRF's `APIException`, so
those call sites are untouched and DRF's handler renders `{"detail": …}` with
the right status.

## Auth

`core/authentication.py` mints and validates tokens through
`app.core.security` — one implementation of the claim set (`sub`, `type`,
`iat`, `exp`, plus `email`/`role` on access tokens), signed HS256.

The authenticated principal is the **SQLAlchemy `User`**, because that is what
every service expects to be handed. Passwords are bcrypt hashes checked with
`bcrypt` directly, not a Django password hasher.

DRF's own `IsAuthenticated` reads `user.is_authenticated`, which that model does
not carry — `core.permissions.IsAuthenticated` is used instead.

Django admin authenticates against its own `auth_user` table. An admin login is
not an API login.

## Config

`.env` in this directory is authoritative. `config/settings.py` loads it into
`os.environ` before anything imports `app.core.config`, so the Pydantic settings
the services read and Django's settings can never disagree about the database.
