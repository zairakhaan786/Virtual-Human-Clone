"""Test configuration: isolated SQLite (async) database per test run."""
import os

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

os.environ.setdefault("SECRET_KEY", "test-secret-key-for-ci-only")
os.environ.setdefault("ENCRYPTION_KEY", "")
os.environ.setdefault("SMS_PROVIDER", "console")
os.environ.setdefault("OPENAI_API_KEY", "")
os.environ.setdefault("TESTING", "true")
# effectively disable rate limiting inside the test suite
os.environ.setdefault("RATE_LIMIT_DEFAULT", "10000/minute")
os.environ.setdefault("RATE_LIMIT_AUTH", "10000/minute")

from app.core import config  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _settings():
    cfg = config.get_settings()
    yield cfg


from app.db.base import Base, get_db, get_session_factory  # noqa: E402
from app.main import create_app  # noqa: E402


@pytest.fixture(scope="session")
def engine():
    # StaticPool: every session shares ONE in-memory sqlite connection
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:", poolclass=StaticPool
    )
    yield engine


@pytest_asyncio.fixture
async def client(engine):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    Session = async_sessionmaker(engine, expire_on_commit=False)

    async def override_get_db():
        async with Session() as session:
            yield session

    async def override_session_factory():
        return Session

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_session_factory] = override_session_factory

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac

    app.dependency_overrides.clear()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


REGISTERED_USER = {
    "email": "maya@example.com",
    "password": "SuperSecure123!",
    "full_name": "Maya Khan",
    "consent_given": True,
}


async def register_and_login(client: AsyncClient) -> dict:
    """Returns auth headers for a fresh user."""
    reg = await client.post("/api/v1/auth/register", json=REGISTERED_USER)
    assert reg.status_code == 201, reg.text
    return {"Authorization": f"Bearer {reg.json()['access_token']}"}
