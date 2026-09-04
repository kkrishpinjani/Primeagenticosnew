# Real, self-hosted Dify (local dev)

This folder is the official Dify Community Edition docker-compose deployment
(`docker/` from https://github.com/langgenius/dify, sparse-checked-out —
`README.md` in this folder is Dify's own, unmodified). Only `.env` differs
from upstream defaults: the single public entrypoint (nginx) is remapped off
80/443 to avoid colliding with the rest of this project's stack.

- **Console / API**: http://localhost:3002 (mapped from nginx's port 80)
- **Admin login**: `admin@primeagentic.ai` / `Prime@123` — same demo
  convention as `DEMO_EMAIL`/`DEMO_PASSWORD` in `backend/.env.example`.
- **Start**: `docker compose up -d` from this folder
- **Stop**: `docker compose down` (add `-v` to also delete Postgres/Redis/
  Weaviate data)
- **Sidebar**: the frontend's "Dify Console" nav item (`NEXT_PUBLIC_DIFY_CONSOLE_URL`
  in `frontend/.env.local`) opens this directly, in a new tab.

To wire an app built here into the platform's own governed Dify workspace
(`/dify` in the frontend — Sprint 20), create the app in this console, open
**API Access**, copy its Service API base URL (`http://localhost:3002/v1`)
and key, and use **Connect Application** in `/dify` → Applications.

Not deployed to production (`docker-compose.prod.yml` is untouched) — this
is a local dev instance only, disabled/unhealthy-by-default state is
expected until the containers are running.
