"""Fernet symmetric encryption for data at rest (medical files, sensitive fields)."""
import base64

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings

_fernet: Fernet | None = None


def _get_fernet() -> Fernet:
    global _fernet
    if _fernet is None:
        key = settings.ENCRYPTION_KEY
        if not key:
            # Derive a stable dev key; in production ENCRYPTION_KEY must be set.
            seed = f"{settings.SECRET_KEY}:vhc-file-encryption".encode()
            key = base64.urlsafe_b64encode(hashlib_sha256(seed))
        _fernet = Fernet(key)
    return _fernet


def hashlib_sha256(data: bytes) -> bytes:
    import hashlib

    return hashlib.sha256(data).digest()


def encrypt_bytes(data: bytes) -> bytes:
    return _get_fernet().encrypt(data)


def decrypt_bytes(token: bytes) -> bytes:
    try:
        return _get_fernet().decrypt(token)
    except InvalidToken as e:
        raise ValueError("Decryption failed - wrong encryption key or corrupted data") from e


def generate_key() -> str:
    return Fernet.generate_key().decode()


def validate_production_secrets() -> None:
    """Fail fast in production when signing or encryption secrets are weak/missing."""
    if not settings.is_production:
        return
    if not settings.ENCRYPTION_KEY:
        raise RuntimeError("ENCRYPTION_KEY must be set in production")
    if settings.SECRET_KEY == "change-me-in-production" or len(settings.SECRET_KEY) < 24:
        raise RuntimeError("A strong SECRET_KEY (>= 24 chars) must be set in production")


if not settings.ENCRYPTION_KEY and settings.is_production:
    raise RuntimeError("ENCRYPTION_KEY must be set in production")
