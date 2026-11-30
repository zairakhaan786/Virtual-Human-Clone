"""Virtual Human Clone Platform - FastAPI application factory."""
from contextlib import asynccontextmanager
import logging
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from sqlalchemy import text

from app.core.config import settings
from app.core.encryption import validate_production_secrets
from app.core.rate_limit import get_limiter
from app.db.base import AsyncSessionLocal, init_db

logging.basicConfig(level=settings.LOG_LEVEL,
                    format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger(__name__)

if settings.SENTRY_DSN:
    try:
        import sentry_sdk

        sentry_sdk.init(dsn=settings.SENTRY_DSN, environment=settings.ENV, traces_sample_rate=0.1)
        logger.info("Sentry monitoring enabled")
    except ImportError:
        logger.warning("SENTRY_DSN set but sentry-sdk not installed; skipping.")

DESCRIPTION = """
One Person -> One Digital Clone.

AI-powered digital human platform: body measurements, 3D profile, health records,
fashion intelligence, personal knowledge, and a RAG assistant over your own data.
"""


@asynccontextmanager
async def lifespan(app: FastAPI):
    validate_production_secrets()
    await init_db()
    logger.info("%s started (env=%s)", settings.APP_NAME, settings.ENV)
    yield


def create_app() -> FastAPI:
    from app.modules.auth.router import router as auth_router
    from app.modules.assistant.router import router as assistant_router
    from app.modules.clone.router import router as clone_router
    from app.modules.dashboard.router import router as dashboard_router
    from app.modules.fashion.router import router as fashion_router
    from app.modules.healthcare.router import router as healthcare_router
    from app.modules.knowledge.router import build_crud_router
    from app.modules.knowledge.summary import router as knowledge_summary_router
    from app.modules.scan.router import router as scan_router
    from app.modules.timeline.router import router as timeline_router

    limiter = get_limiter()

    app = FastAPI(
        title=settings.APP_NAME,
        version="1.0.0",
        description=DESCRIPTION,
        lifespan=lifespan,
        docs_url="/docs" if settings.DEBUG else None,  # API explorer disabled in prod
        redoc_url=None,
    )
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, lambda r, e:
                              _rate_limit_handler(r, e))
    app.add_middleware(SlowAPIMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    api = settings.API_V1_PREFIX
    app.include_router(auth_router, prefix=api)
    app.include_router(clone_router, prefix=api)
    app.include_router(timeline_router, prefix=api)
    app.include_router(healthcare_router, prefix=api)
    app.include_router(build_crud_router(), prefix=api)
    app.include_router(knowledge_summary_router, prefix=api)
    app.include_router(fashion_router, prefix=api)
    app.include_router(assistant_router, prefix=api)
    app.include_router(scan_router, prefix=api)
    app.include_router(dashboard_router, prefix=api)

    @app.middleware("http")
    async def security_headers_middleware(request: Request, call_next):
        req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex
        response = await call_next(request)
        response.headers["X-Request-ID"] = req_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(self), microphone=()"
        if settings.is_production:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

    @app.get("/health", tags=["system"])
    async def health():
        return {"status": "ok", "app": settings.APP_NAME, "version": "1.0.0",
                "ai_enabled": bool(settings.OPENAI_API_KEY)}

    @app.get("/ready", tags=["system"])
    async def ready():
        from app.services.cache import get_redis
        from app.services.rag_index import _get_client

        checks: dict[str, str] = {"database": "error", "redis": "unavailable", "chroma": "unavailable"}
        try:
            async with AsyncSessionLocal() as session:
                await session.execute(text("SELECT 1"))
            checks["database"] = "ok"
        except Exception:
            checks["database"] = "error"

        try:
            r = await get_redis()
            if r is not None:
                await r.ping()
                checks["redis"] = "ok"
        except Exception:
            checks["redis"] = "unavailable"

        try:
            chroma_client = _get_client()
            if chroma_client is not None:
                chroma_client.heartbeat()
                checks["chroma"] = "ok"
        except Exception:
            checks["chroma"] = "unavailable"

        code = 200 if checks["database"] == "ok" else 503
        return JSONResponse(status_code=code, content={"status": "ready" if code == 200 else "degraded", "checks": checks})

    return app


def _rate_limit_handler(request, exc):
    from fastapi.responses import JSONResponse

    return JSONResponse(status_code=429,
                        content={"detail": "Rate limit exceeded. Slow down."})


app = create_app()
