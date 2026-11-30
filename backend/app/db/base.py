"""Async SQLAlchemy engine and session management.

Fail-fast: no SQLite fallback. If Postgres is unreachable the app refuses to
start so misconfiguration never silently degrades in production.
"""
import logging

from sqlalchemy import JSON
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings

logger = logging.getLogger(__name__)

# Portable JSON: native JSONB on Postgres, plain JSON elsewhere (tests).
JSONType = JSON().with_variant(JSONB(), "postgresql")


class Base(DeclarativeBase):
    pass


def normalize_db_url(url: str) -> str:
    """Normalize Render/Heroku Postgres URLs to use asyncpg while leaving SQLite untouched."""
    if url.startswith("postgres://"):
        return "postgresql+asyncpg://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        return "postgresql+asyncpg://" + url[len("postgresql://"):]
    return url


DB_URL = normalize_db_url(settings.DATABASE_URL)

_engine_kwargs: dict = {"echo": settings.DEBUG and settings.ENV == "development",
                        "pool_pre_ping": True}
if not DB_URL.startswith("sqlite"):
    _engine_kwargs.update({"pool_size": 10, "max_overflow": 20})

engine = create_async_engine(DB_URL, **_engine_kwargs)

AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        yield session


async def get_session_factory():
    """Yields the sessionmaker itself - for code that must outlive the request
    cycle (e.g., SSE generators writing after the response body streams)."""
    return AsyncSessionLocal


async def init_db() -> None:
    """Create tables on startup. Alembic owns schema changes in production;
    create_all keeps dev/bootstrap simple and matches Alembic's initial revision."""
    if settings.ENV not in ("production", "prod"):
        from app import models  # noqa: F401 - ensure all models are registered

        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        logger.info("Database initialized")
