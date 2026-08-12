"""Application configuration.

All settings are environment-driven so the same image runs locally
(SQLite, no infra) and in docker-compose (MySQL, Redis, Neo4j).
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- Application ---------------------------------------------------
    APP_NAME: str = "PrimeAgenticOS"
    APP_VERSION: str = "0.1.0"
    API_V1_PREFIX: str = "/api/v1"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    # --- Security ------------------------------------------------------
    SECRET_KEY: str = "change-me-in-production-primeagenticos-dev-secret"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # --- Database ------------------------------------------------------
    # Defaults to a local SQLite file so the backend boots with zero infra.
    # docker-compose overrides this with the MySQL DSN.
    DATABASE_URL: str = "mysql+pymysql://prime:prime@127.0.0.1:3307/primeagenticos"

    # --- CORS ----------------------------------------------------------
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    # --- LLM runtime ---------------------------------------------------
    # 'ollama' runs fully local with no API key. 'anthropic'/'openai' are
    # wired the same way but need a key in the matching *_API_KEY setting.
    LLM_PROVIDER: str = "ollama"
    OLLAMA_BASE_URL: str = "http://127.0.0.1:11434"
    OLLAMA_DEFAULT_MODEL: str = "qwen2.5:7b"
    OLLAMA_EMBED_MODEL: str = "nomic-embed-text"
    # Keeps the weights resident between calls; a cold load costs ~20s.
    OLLAMA_KEEP_ALIVE: str = "30m"
    # A local 7B on CPU is slow — generous, since a real run is not a mistake.
    LLM_TIMEOUT_SECONDS: int = 300
    # Guards against a model that loops tool calls forever.
    # Six, not four: an agent that guesses wrong on its first couple of tool
    # calls needs room to recover and still write an answer. At four it gets
    # halted mid-sentence and the run is recorded as a failure.
    LLM_MAX_TOOL_ITERATIONS: int = 6

    # USD per 1,000 tokens, used to cost executions in the Runtime Center.
    # Zero by default because the default provider is local Ollama, where the
    # marginal cost of a token genuinely is nothing — reporting a dollar figure
    # for it would be fiction. Set this when pointing at a metered API.
    LLM_COST_PER_1K_TOKENS: float = 0.0

    # Shared token guarding /monitoring/metrics. Empty leaves the scrape
    # endpoint open, which is fine on a private network and not otherwise.
    METRICS_TOKEN: str = ""

    # --- Tracing ---------------------------------------------------------
    # Off by default: with no collector running, an exporter would retry
    # against nothing on every request.
    OTEL_ENABLED: bool = False
    OTEL_EXPORTER_OTLP_ENDPOINT: str = "http://localhost:4318"
    OTEL_SERVICE_NAME: str = ""

    # --- Task queue ------------------------------------------------------
    # Off by default so the platform runs with no Redis. When enabled,
    # workflow execution is handed to a Celery worker instead of running
    # inline in the request.
    CELERY_ENABLED: bool = False

    # --- Single sign-on (OIDC) -------------------------------------------
    # Unset by default; local password auth remains the only method until
    # an issuer and client credentials are supplied.
    OIDC_ISSUER: str = ""
    OIDC_CLIENT_ID: str = ""
    OIDC_CLIENT_SECRET: str = ""
    OIDC_SCOPES: str = "openid email profile"
    # Create a local account on first successful sign-in.
    OIDC_AUTO_PROVISION: bool = True
    OIDC_DEFAULT_ROLE: str = "viewer"
    OIDC_DEFAULT_ORG_SLUG: str = ""
    # Refuse identities the provider has not verified the email for.
    OIDC_REQUIRE_VERIFIED_EMAIL: bool = True

    ANTHROPIC_API_KEY: str = ""
    OPENAI_API_KEY: str = ""

    # --- LangChain ecosystem --------------------------------------------
    # Tracing is opt-in: with no key, runs execute normally and untraced.
    LANGSMITH_API_KEY: str = ""
    LANGSMITH_ENDPOINT: str = "https://api.smith.langchain.com"
    LANGSMITH_PROJECT: str = "primeagenticos"

    # Langflow runs as its own service; point at it to execute published flows.
    LANGFLOW_BASE_URL: str = ""
    LANGFLOW_API_KEY: str = ""

    # --- External integrations -----------------------------------------
    N8N_BASE_URL: str = ""
    N8N_API_KEY: str = ""
    DIFY_BASE_URL: str = ""
    DIFY_API_KEY: str = ""

    # --- External services (wired in later phases) ---------------------
    REDIS_URL: str = "redis://localhost:6379/0"

    # --- Knowledge layer ------------------------------------------------
    # Points at the existing `agenticos` stack. PrimeAgenticOS writes only to
    # its own Qdrant collection and its own Neo4j label namespace, so data
    # created by other projects sharing these services is never modified.
    NEO4J_URI: str = "bolt://127.0.0.1:7687"
    NEO4J_USER: str = "neo4j"
    NEO4J_PASSWORD: str = "password"
    NEO4J_DATABASE: str = "neo4j"

    QDRANT_URL: str = "http://127.0.0.1:6343"
    QDRANT_COLLECTION: str = "primeagenticos_memory"
    # nomic-embed-text emits 768 dimensions. An existing collection built with
    # a different model (e.g. 384-dim MiniLM) is incompatible and must not be
    # reused — hence our own collection name.
    EMBED_DIMENSIONS: int = 768

    # --- Demo seed -----------------------------------------------------
    SEED_ON_STARTUP: bool = True
    DEMO_EMAIL: str = "admin@primeagentic.ai"
    DEMO_PASSWORD: str = "Prime@123"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
