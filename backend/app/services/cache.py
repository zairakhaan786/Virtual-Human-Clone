"""Redis cache service with in-memory fallback (dev without Redis)."""
import asyncio
import json
import logging
from typing import Any

from app.core.config import settings

logger = logging.getLogger(__name__)

_memory_store: dict[str, tuple[str, float]] = {}
_redis = None
_redis_available = False
_redis_loop: asyncio.AbstractEventLoop | None = None

try:
    import redis.asyncio as aioredis
except ImportError:
    aioredis = None


async def get_redis():
    """Returns a loop-safe Redis client or None.

    The client is bound to the event loop that created it. If the running
    loop changed (e.g. per-test event loops), the stale client is discarded
    and recreated so a closed loop can never poison later requests.
    """
    global _redis, _redis_available, _redis_loop
    if aioredis is None:
        return None
    loop = asyncio.get_running_loop()
    if _redis is not None and _redis_loop is not loop:
        try:
            await _redis.aclose()
        except Exception:
            pass
        _redis = None
        _redis_available = False
    if _redis is None:
        try:
            client = aioredis.from_url(settings.REDIS_URL, decode_responses=True,
                                       socket_connect_timeout=1)
            await client.ping()
            _redis = client
            _redis_loop = loop
            _redis_available = True
            logger.info("Redis connected")
        except Exception as e:
            logger.warning("Redis unavailable, using memory cache: %s", e)
            _redis_available = False
            return None
    return _redis if _redis_available else None


async def cache_get(key: str) -> Any | None:
    r = await get_redis()
    if r:
        val = await r.get(key)
        return json.loads(val) if val else None
    entry = _memory_store.get(key)
    if not entry:
        return None
    import time

    raw, expires = entry
    if expires and time.time() > expires:
        _memory_store.pop(key, None)
        return None
    return json.loads(raw)


async def cache_set(key: str, value: Any, ttl: int = 300) -> None:
    payload = json.dumps(value, default=str)
    r = await get_redis()
    if r:
        await r.set(key, payload, ex=ttl)
        return
    import time

    _memory_store[key] = (payload, time.time() + ttl)


async def cache_delete_pattern(pattern: str) -> None:
    r = await get_redis()
    if r:
        keys = [k async for k in r.scan_iter(match=pattern)]
        if keys:
            await r.delete(*keys)
        return
    for k in list(_memory_store):
        if k.startswith(pattern.rstrip("*")):
            _memory_store.pop(k, None)


def user_cache_key(user_id: str, scope: str) -> str:
    return f"vhc:{user_id}:{scope}"
