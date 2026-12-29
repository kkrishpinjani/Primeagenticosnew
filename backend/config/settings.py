"""Django settings for PrimeAgenticOS.

Environment-driven. `.env` in this directory is the single source of
configuration; the values are pushed into `os.environ` before anything imports
`app.core.config`, so the Pydantic settings the service layer reads and these
Django settings can never disagree about which database is in use.
"""

import os
from datetime import timedelta
from pathlib import Path
from urllib.parse import unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent


def _load_env(path: Path) -> None:
    """Minimal .env reader — avoids a dependency for ~20 lines of parsing."""
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip())


# This project's own .env is authoritative. The legacy FastAPI location is
# still read as a fallback so a checkout that has not migrated its config yet
# still boots with the right database.
_load_env(BASE_DIR / ".env")
_load_env(REPO_ROOT / "backend" / ".env")

SECRET_KEY = os.environ.get("SECRET_KEY", "change-me-in-production-primeagenticos-dev-secret")
DEBUG = os.environ.get("DEBUG", "true").lower() == "true"

# The loopback names keep `runserver` working with no configuration. Any other
# origin — a server IP, a domain — has to be named in ALLOWED_HOSTS, or Django
# rejects the request with a 400 before it reaches a view.
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "0.0.0.0", "[::1]"] + [
    h.strip() for h in os.environ.get("ALLOWED_HOSTS", "").split(",") if h.strip()
]

INSTALLED_APPS = [
    "daphne",  # before staticfiles: it takes over runserver to serve ASGI/websockets
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "corsheaders",
    "core",
    "prime_ontology",  # Advanced Ontology engine (github.com/Vanshh0407/Primeontology)
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]


# --- Database -----------------------------------------------------------
# Parsed from the same DATABASE_URL the FastAPI backend uses, so both point at
# one MySQL instance and neither can silently drift onto a different database.
def _database_from_url(url: str) -> dict:
    parsed = urlparse(url)
    if parsed.scheme.startswith("sqlite"):
        return {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / (parsed.path.lstrip("/") or "db.sqlite3"),
        }
    return {
        "ENGINE": "django.db.backends.mysql",
        "NAME": parsed.path.lstrip("/"),
        "USER": unquote(parsed.username or ""),
        "PASSWORD": unquote(parsed.password or ""),
        "HOST": parsed.hostname or "127.0.0.1",
        "PORT": str(parsed.port or 3306),
        "OPTIONS": {"charset": "utf8mb4"},
    }


DATABASES = {
    "default": _database_from_url(
        os.environ.get(
            "DATABASE_URL", "mysql+pymysql://prime:prime@127.0.0.1:3307/primeagenticos"
        )
    )
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
# The existing columns are MySQL DATETIME holding naive UTC, and SQLAlchemy
# reads and writes them naive. With USE_TZ=True Django would label every value
# as aware and serialise it with a "Z" the frontend has never received before,
# so the two backends would disagree about timestamps on the same rows.
USE_TZ = False

STATIC_URL = "static/"
DEFAULT_AUTO_FIELD = "django.db.models.AutoField"

# --- API ----------------------------------------------------------------
REST_FRAMEWORK = {
    # Order matters: a browser session (Bearer) is preferred, and the API-key
    # scheme only runs when no bearer token was presented.
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "core.authentication.PrimeJWTAuthentication",
        "core.authentication.ApiKeyAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": ("core.permissions.IsAuthenticated",),
    "DEFAULT_RENDERER_CLASSES": ("rest_framework.renderers.JSONRenderer",),
    "UNAUTHENTICATED_USER": None,
    # Matches Pydantic's output for a naive datetime. DRF's default appends
    # microseconds, which the FastAPI responses do not carry.
    "DATETIME_FORMAT": "%Y-%m-%dT%H:%M:%S",
}

# Token lifetimes and the signing algorithm mirror the FastAPI service exactly:
# during cutover a token minted by either backend must validate against both.
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.environ.get("ACCESS_TOKEN_EXPIRE_MINUTES", 60))
REFRESH_TOKEN_EXPIRE_DAYS = int(os.environ.get("REFRESH_TOKEN_EXPIRE_DAYS", 7))
JWT_ALGORITHM = "HS256"
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
    "ALGORITHM": JWT_ALGORITHM,
    "SIGNING_KEY": SECRET_KEY,
}

CORS_ALLOWED_ORIGINS = [
    o.strip()
    for o in os.environ.get(
        "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
    ).split(",")
    if o.strip()
]
CORS_ALLOW_CREDENTIALS = True

# The REST API authenticates with a bearer token and is exempt, but the Django
# admin at /django-admin/ posts a session form. With DEBUG off, Django requires
# any non-loopback origin it should trust to be named explicitly.
CSRF_TRUSTED_ORIGINS = [o for o in CORS_ALLOWED_ORIGINS if "://" in o]

# --- Server -------------------------------------------------------------
# Pinned so `manage.py runserver` with no argument always binds the port the
# frontend's NEXT_PUBLIC_API_BASE_URL and CORS_ORIGINS already hard-code.
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", 8000))

CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
}

# --- Advanced Ontology (prime_ontology) -----------------------------------
# Identity comes from the same JWT the rest of the API uses (see core/ontology_identity.py).
PRIME_ONTOLOGY_IDENTITY = "core.ontology_identity.host_identity"
PRIME_ONTOLOGY_EMBEDDINGS = os.environ.get("PRIME_ONTOLOGY_EMBEDDINGS", "hash")  # offline + deterministic
