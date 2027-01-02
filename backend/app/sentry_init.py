import sentry_sdk

from app.config import settings

DEFAULT_RELEASE = "riotbase@1.3.1"


def init_sentry() -> bool:
    """
    Initialize Sentry SDK for FastAPI, SQLAlchemy, logging, tracing, and profiling.
    No-op when SENTRY_DSN is unset so self-hosted deployments stay zero-config by default.
    """
    dsn = (settings.SENTRY_DSN or "").strip()
    if not dsn:
        return False

    env = (settings.SENTRY_ENVIRONMENT or "development").strip() or "development"
    is_dev = env.lower() in {"dev", "development", "local"}

    traces_rate = (
        settings.SENTRY_TRACES_SAMPLE_RATE
        if settings.SENTRY_TRACES_SAMPLE_RATE is not None
        else (1.0 if is_dev else 0.1)
    )
    profile_rate = (
        settings.SENTRY_PROFILE_SESSION_SAMPLE_RATE
        if settings.SENTRY_PROFILE_SESSION_SAMPLE_RATE is not None
        else (1.0 if is_dev else 0.1)
    )

    sentry_sdk.init(
        dsn=dsn,
        environment=env,
        release=(settings.SENTRY_RELEASE or DEFAULT_RELEASE).strip(),
        data_collection={"user_info": True},
        traces_sample_rate=traces_rate,
        profile_session_sample_rate=profile_rate,
        profile_lifecycle="trace",
    )
    return True
