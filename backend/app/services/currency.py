"""Multi-currency conversion service (base: INR) with Redis/memory caching."""
import logging

import httpx

from app.core.config import settings
from app.services.cache import cache_get, cache_set

logger = logging.getLogger(__name__)

SUPPORTED_CURRENCIES = ("INR", "USD", "EUR", "GBP", "CAD")

SYMBOLS: dict[str, str] = {
    "INR": "₹",
    "USD": "$",
    "EUR": "€",
    "GBP": "£",
    "CAD": "C$",
}

FALLBACK_RATES: dict[str, float] = {
    "INR": 1.0,
    "USD": 0.012,
    "EUR": 0.011,
    "GBP": 0.0095,
    "CAD": 0.0165,
}

CACHE_KEY = "vhc:currency:rates:INR"
CACHE_TTL_SECONDS = 6 * 3600


async def get_rates() -> dict:
    """Return exchange rates relative to 1 INR, fetching live rates when online."""
    cached = await cache_get(CACHE_KEY)
    if isinstance(cached, dict) and "rates" in cached:
        return cached

    rates = dict(FALLBACK_RATES)
    source = "fallback"

    if not settings.TESTING:
        try:
            async with httpx.AsyncClient(timeout=5) as client:
                resp = await client.get("https://open.er-api.com/v6/latest/INR")
                resp.raise_for_status()
                api_rates = resp.json().get("rates", {})
                if isinstance(api_rates, dict) and all(c in api_rates for c in SUPPORTED_CURRENCIES):
                    rates = {c: round(float(api_rates[c]), 6) for c in SUPPORTED_CURRENCIES}
                    rates["INR"] = 1.0
                    source = "live"
        except Exception as e:
            logger.warning("Live currency rate lookup failed, using fallback: %s", e)

    payload = {
        "base": "INR",
        "rates": rates,
        "symbols": SYMBOLS,
        "supported": list(SUPPORTED_CURRENCIES),
        "source": source,
    }
    await cache_set(CACHE_KEY, payload, ttl=CACHE_TTL_SECONDS)
    return payload


def convert_amount(
    amount_inr: float,
    target_currency: str = "INR",
    rates: dict[str, float] | None = None,
) -> dict:
    """Convert an INR amount to target_currency using provided or fallback rates."""
    code = (target_currency or "INR").upper().strip()
    if code not in SUPPORTED_CURRENCIES:
        code = "INR"
    rate_map = rates or FALLBACK_RATES
    rate = float(rate_map.get(code, FALLBACK_RATES[code]))
    converted = round(float(amount_inr), 2) if code == "INR" else round(float(amount_inr) * rate, 2)
    return {
        "base_amount_inr": round(float(amount_inr), 2),
        "converted_amount": converted,
        "base_currency": "INR",
        "target_currency": code,
        "symbol": SYMBOLS[code],
        "rate": rate,
    }
