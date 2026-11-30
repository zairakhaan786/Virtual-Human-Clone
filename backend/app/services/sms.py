"""SMS provider abstraction for phone OTP.

Providers: console (dev - logs the code) and twilio.
Adding a provider = one function in _PROVIDERS.
"""
import logging
import secrets

from app.core.config import settings

logger = logging.getLogger(__name__)


def generate_otp() -> str:
    return f"{secrets.randbelow(1000000):06d}"


async def send_sms(phone: str, body: str) -> bool:
    provider = settings.SMS_PROVIDER
    if provider == "twilio" and settings.TWILIO_ACCOUNT_SID:
        return await _send_twilio(phone, body)
    if settings.is_production:
        logger.error("SMS provider not configured in production; refusing to log OTP.")
        return False
    logger.info("[OTP-DEV] phone=%s message=%s", phone, body)
    return True


async def _send_twilio(phone: str, body: str) -> bool:
    try:
        from twilio.rest import Client

        client = Client(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN)
        client.messages.create(to=phone, from_=settings.TWILIO_FROM_NUMBER, body=body)
        return True
    except ImportError:
        if settings.is_production:
            logger.error("Twilio package not installed in production; cannot deliver SMS.")
            return False
        logger.warning("Twilio package not installed; falling back to dev console logging.")
        logger.info("[OTP-DEV fallback] phone=%s message=%s", phone, body)
        return True
    except Exception as e:
        logger.error("Twilio SMS failed: %s", e)
        return False
