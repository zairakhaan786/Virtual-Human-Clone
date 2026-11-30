"""Security primitives: password hashing, JWT creation/validation,
refresh token generation, RBAC dependencies."""
import hashlib
import hmac
import secrets
import time
import uuid

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.base import get_db
from app.models.user import RefreshToken, User, UserRole
from app.services.cache import cache_get, cache_set

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer_scheme = HTTPBearer(auto_error=False)

ROLE_HIERARCHY = {
    UserRole.user: 0,
    UserRole.healthcare_provider: 1,
    UserRole.admin: 2,
}


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str | None) -> bool:
    if not hashed:
        return False
    return pwd_context.verify(plain, hashed)


def create_access_token(user_id: uuid.UUID, role: str) -> str:
    now = int(time.time())
    payload = {
        "sub": str(user_id),
        "role": role,
        "type": "access",
        "exp": now + settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "iat": now,
        "jti": secrets.token_hex(8),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


async def revoke_access_token(jti: str | None, ttl_seconds: int | None = None) -> None:
    if not jti:
        return
    await cache_set(
        f"vhc:revoked_jti:{jti}",
        True,
        ttl=ttl_seconds or (settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60 + 60),
    )


async def revoke_all_user_access_tokens(user_id: uuid.UUID) -> None:
    await cache_set(
        f"vhc:revoked_user_before:{user_id}",
        int(time.time()),
        ttl=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60 + 60,
    )


def decode_access_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except JWTError as e:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token") from e
    if payload.get("type") != "access":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token type")
    return payload


def generate_refresh_token() -> tuple[str, str]:
    """Returns (plaintext_token, sha256_hash). Only the hash is stored."""
    token = secrets.token_urlsafe(48)
    return token, hashlib.sha256(token.encode()).hexdigest()


async def rotate_refresh_token(db: AsyncSession, old_hash: str, new_hash: str) -> None:
    result = await db.execute(
        select(RefreshToken).where(RefreshToken.token_hash == old_hash)
    )
    row = result.scalar_one_or_none()
    if row:
        row.is_revoked = True


async def get_current_token_payload(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict:
    if credentials is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    payload = decode_access_token(credentials.credentials)
    jti = payload.get("jti")
    if jti and await cache_get(f"vhc:revoked_jti:{jti}"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token revoked")
    user_id = payload.get("sub")
    if user_id:
        revoked_before = await cache_get(f"vhc:revoked_user_before:{user_id}")
        if revoked_before is not None:
            iat = payload.get("iat")
            if isinstance(iat, (int, float)) and int(iat) <= int(revoked_before):
                raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session invalidated")
    return payload


async def get_current_user(
    payload: dict = Depends(get_current_token_payload),
    db: AsyncSession = Depends(get_db),
) -> User:
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token payload")
    result = await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User inactive or not found")
    return user


def require_roles(*roles: UserRole):
    async def checker(user: User = Depends(get_current_user)) -> User:
        if ROLE_HIERARCHY[UserRole(user.role)] < min(ROLE_HIERARCHY[r] for r in roles):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Insufficient permissions")
        return user

    return checker


require_admin = require_roles(UserRole.admin)


def constant_time_compare(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())
