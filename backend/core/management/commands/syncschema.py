"""Bring the database up to the current SQLAlchemy models.

SQLAlchemy owns the application schema, not Django's migration system — every
model in `core/models.py` is `managed=False`. `docker-entrypoint.sh` already
runs this work on container boot, but `manage.py runserver` does not, so a
developer who pulls a branch that added a model gets 500s from every route that
touches it until someone remembers to run a script.

This is that step, as a first-class command:

    python manage.py syncschema

It is additive only — `create_all` skips existing tables and `sync_schema` adds
columns a model gained, never dropping or retyping one — so it cannot lose data
and is safe to run repeatedly. Demo rows are a separate concern and are not
touched; use `python -m app.db.seed` for those.
"""

from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Create missing tables and columns for the SQLAlchemy models (additive only)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--check",
            action="store_true",
            help="Report what is missing and exit non-zero, without changing anything.",
        )

    def handle(self, *args, **options):
        from sqlalchemy import inspect

        import app.models  # noqa: F401  - registers every model on Base.metadata
        from app.core.config import settings
        from app.db.schema_sync import sync_schema
        from app.db.session import Base, engine

        self.stdout.write(f"Database: {self._safe_url(settings.DATABASE_URL)}")

        inspector = inspect(engine)
        existing = set(inspector.get_table_names())
        missing_tables = [t.name for t in Base.metadata.sorted_tables if t.name not in existing]

        missing_columns: list[str] = []
        for table in Base.metadata.sorted_tables:
            if table.name not in existing:
                continue
            present = {c["name"] for c in inspector.get_columns(table.name)}
            missing_columns += [
                f"{table.name}.{c.name}" for c in table.columns if c.name not in present
            ]

        if options["check"]:
            if not (missing_tables or missing_columns):
                self.stdout.write(self.style.SUCCESS("Schema is up to date."))
                return
            for name in missing_tables:
                self.stdout.write(self.style.WARNING(f"  missing table   {name}"))
            for name in missing_columns:
                self.stdout.write(self.style.WARNING(f"  missing column  {name}"))
            raise SystemExit(1)

        if not (missing_tables or missing_columns):
            self.stdout.write(self.style.SUCCESS("Schema is already up to date."))
            return

        Base.metadata.create_all(bind=engine)
        applied_columns = sync_schema(engine)

        for name in missing_tables:
            self.stdout.write(self.style.SUCCESS(f"  created table   {name}"))
        for name in applied_columns:
            self.stdout.write(self.style.SUCCESS(f"  added column    {name}"))

        self.stdout.write(
            self.style.SUCCESS(
                f"\nSchema synced — {len(missing_tables)} table(s), "
                f"{len(applied_columns)} column(s). No existing data was modified."
            )
        )

    @staticmethod
    def _safe_url(url: str) -> str:
        """The DSN without its password — this prints to a shared terminal."""
        if "@" not in url:
            return url
        scheme, _, rest = url.partition("://")
        return f"{scheme}://***@{rest.partition('@')[2]}"
