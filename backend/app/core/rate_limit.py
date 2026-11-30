"""SlowAPI rate limiting wired to Redis when available, in-memory otherwise."""
import logging

from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import settings

logger = logging.getLogger(__name__)

_limiter: Limiter | None = None


def _redis_reachable() -> bool:
    try:
        import redis as sync_redis

        client = sync_redis.from_url(settings.REDIS_URL, socket_connect_timeout=0.5)
        try:
            client.ping()
            return True
        finally:
            try:
                client.close()
            except Exception:
                pass
    except Exception:
        return False


def get_limiter() -> Limiter:
    global _limiter
    if _limiter is None:
        storage_uri = settings.REDIS_URL if _redis_reachable() else None
        if storage_uri:
            logger.info("Rate limiter backend: redis")
        else:
            logger.info("Rate limiter backend: in-memory")
        _limiter = Limiter(
            key_func=get_remote_address,
            default_limits=[settings.RATE_LIMIT_DEFAULT],
            storage_uri=storage_uri,
        )
    return _limiter
