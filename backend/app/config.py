from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        extra="ignore",
        validate_default=True,
        hide_input_in_errors=True,
    )

    APP_NAME: str = "Band Manager"
    # Required: signs login tokens, so there is deliberately no usable default
    SECRET_KEY: str = ""
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days

    # Leave blank for default SQLite inside /data/app.db
    DATABASE_URL: str | None = None
    DATA_DIR: str = "/data"

    # Optional environment-level defaults (can also be set in InstanceSettings UI)
    ALLOW_PUBLIC_SIGNUP: bool = False
    GOOGLE_PLACES_API_KEY: str | None = None
    SMTP_HOST: str | None = None
    SMTP_PORT: int = 587
    SMTP_USER: str | None = None
    SMTP_PASS: str | None = None
    SMTP_FROM: str | None = None

    # Optional Sentry observability (disabled automatically when SENTRY_DSN is empty)
    SENTRY_DSN: str | None = None
    SENTRY_ENVIRONMENT: str = "development"
    SENTRY_RELEASE: str | None = None
    SENTRY_TRACES_SAMPLE_RATE: float | None = None
    SENTRY_PROFILE_SESSION_SAMPLE_RATE: float | None = None

    @field_validator("SECRET_KEY")
    @classmethod
    def _require_real_secret_key(cls, value: str) -> str:
        value = value.strip()
        # Every placeholder ever shipped in this repo starts with "change-me"
        if not value or value.lower().startswith("change-me"):
            raise ValueError(
                "SECRET_KEY is missing or still a placeholder. "
                "Generate one with 'openssl rand -hex 32' and set it in .env."
            )
        return value

    @field_validator(
        "SENTRY_TRACES_SAMPLE_RATE",
        "SENTRY_PROFILE_SESSION_SAMPLE_RATE",
        mode="before",
    )
    @classmethod
    def _empty_str_to_none(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @property
    def resolved_database_url(self) -> str:
        if self.DATABASE_URL and self.DATABASE_URL.strip():
            url = self.DATABASE_URL.strip()
            # Normalize postgres:// to postgresql+psycopg:// for SQLAlchemy 2.0
            if url.startswith("postgres://"):
                return url.replace("postgres://", "postgresql+psycopg://", 1)
            if url.startswith("postgresql://"):
                return url.replace("postgresql://", "postgresql+psycopg://", 1)
            return url
        return f"sqlite:///{self.DATA_DIR}/app.db"


settings = Settings()