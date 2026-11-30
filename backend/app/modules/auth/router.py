"""Auth module: email/password, Google & Apple OAuth, phone OTP, TOTP MFA,
refresh-token rotation, session management, GDPR consent."""
import base64
import hashlib
import uuid
from datetime import datetime, timedelta, timezone

import httpx
import pyotp
import qrcode
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from io import BytesIO
from jose import jwt as jose_jwt
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.rate_limit import get_limiter
from app.core.security import (
    constant_time_compare,
    create_access_token,
    generate_refresh_token,
    get_current_token_payload,
    get_current_user,
    hash_password,
    revoke_access_token,
    revoke_all_user_access_tokens,
    rotate_refresh_token,
    verify_password,
)
from app.db.base import get_db
from app.models.user import AuthProvider, OtpCode, RefreshToken, User
from app.modules.auth.schemas import (
    AppleCallbackRequest,
    ConsentOut,
    ConsentUpdate,
    GoogleCallbackRequest,
    LoginRequest,
    MfaEnableRequest,
    MfaSetupResponse,
    OtpRequest,
    OtpVerifyRequest,
    PasswordChange,
    RefreshRequest,
    RegisterRequest,
    SessionOut,
    TokenPair,
    UserOut,
)
from app.services.audit import audit
from app.services.cache import cache_delete_pattern
from app.services.rag_index import delete_user_index, index_user_context
from app.services.sms import generate_otp, send_sms
from app.services.storage import delete_user_namespace

router = APIRouter(prefix="/auth", tags=["auth"])
limiter = get_limiter()


# ------------------------------------------------------------------ helpers
async def _issue_tokens(db: AsyncSession, user: User, request: Request) -> TokenPair:
    access = create_access_token(user.id, user.role)
    refresh, refresh_hash = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=refresh_hash,
            device_info=request.headers.get("user-agent", "")[:300],
            ip_address=request.client.host if request.client else None,
            expires_at=RefreshToken.default_expiry(),
        )
    )
    user.last_login_at = datetime.utcnow()
    await db.commit()
    return TokenPair(access_token=access, refresh_token=refresh)


async def _find_or_create_oauth_user(
    db: AsyncSession, provider: AuthProvider, provider_user_id: str,
    email: str | None, name: str | None, picture: str | None,
) -> User:
    result = await db.execute(
        select(User).where(
            User.provider_user_id == provider_user_id, User.auth_provider == provider.value
        )
    )
    user = result.scalar_one_or_none()
    if user is None and email:
        result = await db.execute(select(User).where(User.email == email))
        existing = result.scalar_one_or_none()
        if existing:
            existing.provider_user_id = provider_user_id
            existing.is_verified = True
            await db.commit()
            return existing
    if user is None:
        user = User(
            email=email,
            full_name=name,
            avatar_url=picture,
            auth_provider=provider.value,
            provider_user_id=provider_user_id,
            is_verified=True,
            consent_given=True,  # OAuth consent captured at provider
            consent_date=datetime.utcnow(),
        )
        db.add(user)
        await db.flush()
        await audit(db, action="register", resource="user", user_id=user.id,
                    details={"provider": provider.value})
    return user


# ------------------------------------------------------------ registration
@router.post("/register", response_model=TokenPair, status_code=status.HTTP_201_CREATED)
@limiter.limit(settings.RATE_LIMIT_AUTH)
async def register(payload: RegisterRequest, request: Request, db: AsyncSession = Depends(get_db)):
    if not payload.consent_given:
        raise HTTPException(status.HTTP_400_BAD_REQUEST,
                            "Consent is required to create an account (GDPR)")
    if payload.email:
        existing = (await db.execute(select(User).where(User.email == payload.email))).scalar_one_or_none()
        if existing:
            raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")
    if payload.phone:
        existing = (await db.execute(select(User).where(User.phone == payload.phone))).scalar_one_or_none()
        if existing:
            raise HTTPException(status.HTTP_409_CONFLICT, "Phone already registered")

    user = User(
        email=payload.email,
        phone=payload.phone,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password) if payload.password else None,
        auth_provider=AuthProvider.phone.value if payload.phone and not payload.email
        else AuthProvider.email.value,
        is_verified=False,
        consent_given=True,
        consent_date=datetime.utcnow(),
    )
    db.add(user)
    await db.flush()
    await audit(db, action="register", resource="user", user_id=user.id,
                ip_address=request.client.host if request.client else None)
    tokens = await _issue_tokens(db, user, request)
    return tokens


@router.post("/login", response_model=TokenPair)
@limiter.limit(settings.RATE_LIMIT_AUTH)
async def login(payload: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == payload.email))
    user = result.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.hashed_password):
        await audit(db, action="login_failed", resource="user",
                    details={"email": payload.email}, status="denied")
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account disabled")
    if user.is_mfa_enabled:
        # MFA required: client must complete /mfa/verify-login flow.
        if not payload.totp_code:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "MFA code required",
                                headers={"X-MFA-Required": "true"})
        totp = pyotp.TOTP(user.mfa_secret)
        if not totp.verify(payload.totp_code, valid_window=1):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid MFA code")
    await audit(db, action="login", resource="user", user_id=user.id)
    return await _issue_tokens(db, user, request)


# ------------------------------------------------------------- phone OTP
@router.post("/otp/send")
@limiter.limit(settings.RATE_LIMIT_AUTH)
async def otp_send(payload: OtpRequest, request: Request, db: AsyncSession = Depends(get_db)):
    code = generate_otp()
    code_hash = hashlib.sha256(code.encode()).hexdigest()
    db.add(
        OtpCode(
            phone=payload.phone,
            code_hash=code_hash,
            expires_at=datetime.utcnow() + timedelta(seconds=settings.OTP_EXPIRE_SECONDS),
        )
    )
    await db.commit()
    sent = await send_sms(payload.phone,
                          f"Your Virtual Human Clone verification code: {code} "
                          f"(expires in {settings.OTP_EXPIRE_SECONDS // 60} min)")
    if not sent:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Could not send SMS")
    return {"detail": "Verification code sent"}


@router.post("/otp/verify", response_model=TokenPair)
async def otp_verify(payload: OtpVerifyRequest, request: Request,
                     db: AsyncSession = Depends(get_db)):
    code_hash = hashlib.sha256(payload.code.encode()).hexdigest()
    result = await db.execute(
        select(OtpCode)
        .where(
            OtpCode.phone == payload.phone,
            OtpCode.consumed.is_(False),
            OtpCode.expires_at > datetime.utcnow(),
        )
        .order_by(OtpCode.created_at.desc())
        .limit(1)
    )
    otp_row = result.scalar_one_or_none()
    if not otp_row:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired code")
    if otp_row.attempts >= settings.OTP_MAX_ATTEMPTS:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS,
                            "Too many invalid OTP attempts; request a new code")
    if not constant_time_compare(otp_row.code_hash, code_hash):
        otp_row.attempts += 1
        await db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired code")
    otp_row.consumed = True

    result = await db.execute(select(User).where(User.phone == payload.phone))
    user = result.scalar_one_or_none()
    if user is None:
        user = User(
            phone=payload.phone,
            auth_provider=AuthProvider.phone.value,
            is_verified=True,
            consent_given=True,
            consent_date=datetime.utcnow(),
        )
        db.add(user)
        await db.flush()
        await audit(db, action="register", resource="user", user_id=user.id,
                    details={"provider": "phone"})
    else:
        user.is_verified = True
    await audit(db, action="login", resource="user", user_id=user.id,
                details={"method": "otp"})
    return await _issue_tokens(db, user, request)


# ------------------------------------------------------------ Google OAuth
@router.get("/google")
async def google_login():
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "Google OAuth not configured")
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": "openid email profile",
        "access_type": "offline",
        "prompt": "select_account",
    }
    from urllib.parse import urlencode

    return {
        "authorize_url": f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}"
    }


async def _google_exchange(code: str) -> dict:
    async with httpx.AsyncClient(timeout=15) as client:
        token_resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "redirect_uri": settings.GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        token_resp.raise_for_status()
        access_token = token_resp.json()["access_token"]
        userinfo = await client.get(
            "https://openidconnect.googleapis.com/v1/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        userinfo.raise_for_status()
        return userinfo.json()


@router.post("/google/callback", response_model=TokenPair)
async def google_callback(payload: GoogleCallbackRequest, request: Request,
                          db: AsyncSession = Depends(get_db)):
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "Google OAuth not configured")
    try:
        info = await _google_exchange(payload.code)
    except httpx.HTTPError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Google exchange failed: {e}") from e
    user = await _find_or_create_oauth_user(
        db, AuthProvider.google, info["sub"], info.get("email"),
        info.get("name"), info.get("picture"),
    )
    await audit(db, action="login", resource="user", user_id=user.id,
                details={"provider": "google"})
    return await _issue_tokens(db, user, request)


@router.get("/google/callback")
async def google_callback_get():
    """Browser redirect variant - frontend handles the POST; this exists for direct flows."""
    raise HTTPException(status.HTTP_400_BAD_REQUEST, "Use POST with authorization code")


# ------------------------------------------------------------- Apple OAuth
def _apple_client_secret() -> str:
    """Create a signed ES256 client secret JWT for Apple token exchange."""
    from cryptography.hazmat.primitives.serialization import load_pem_private_key

    if not (settings.APPLE_CLIENT_ID and settings.APPLE_TEAM_ID
            and settings.APPLE_KEY_ID and settings.APPLE_PRIVATE_KEY_PATH):
        raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "Apple Sign-In not configured")
    with open(settings.APPLE_PRIVATE_KEY_PATH, "rb") as fh:
        key_bytes = fh.read()
    private_key = load_pem_private_key(key_bytes, password=None)
    now = int(datetime.utcnow().timestamp())
    payload = {
        "iss": settings.APPLE_TEAM_ID,
        "iat": now,
        "exp": now + 3600,
        "aud": "https://appleid.apple.com",
        "sub": settings.APPLE_CLIENT_ID,
    }
    headers = {"alg": "ES256", "kid": settings.APPLE_KEY_ID}
    return jose_jwt.encode(payload, private_key, algorithm="ES256", headers=headers)


@router.post("/apple/callback", response_model=TokenPair)
async def apple_callback(payload: AppleCallbackRequest, request: Request,
                         db: AsyncSession = Depends(get_db)):
    secret = _apple_client_secret()
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(
            "https://appleid.apple.com/auth/token",
            data={
                "client_id": settings.APPLE_CLIENT_ID,
                "client_secret": secret,
                "code": payload.code,
                "grant_type": "authorization_code",
                "redirect_uri": payload.redirect_uri,
            },
        )
        if resp.status_code != 200:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Apple exchange failed: {resp.text}")
        id_token = resp.json()["id_token"]

    claims = jose_jwt.decode(
        id_token, options={"verify_signature": False}
    )  # signature already verified by Apple's token endpoint over TLS
    user = await _find_or_create_oauth_user(
        db, AuthProvider.apple, claims["sub"], claims.get("email"),
        claims.get("email", "").split("@")[0] if claims.get("email") else None, None,
    )
    await audit(db, action="login", resource="user", user_id=user.id,
                details={"provider": "apple"})
    return await _issue_tokens(db, user, request)


# ------------------------------------------------------------- tokens/me
@router.post("/refresh", response_model=TokenPair)
async def refresh(payload: RefreshRequest, request: Request,
                  db: AsyncSession = Depends(get_db)):
    token_hash = hashlib.sha256(payload.refresh_token.encode()).hexdigest()
    result = await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    row = result.scalar_one_or_none()
    expires_at = (
        row.expires_at.astimezone(timezone.utc).replace(tzinfo=None)
        if row and row.expires_at and row.expires_at.tzinfo is not None
        else (row.expires_at if row else None)
    )
    if not row or row.is_revoked or (expires_at is not None and expires_at < datetime.utcnow()):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid refresh token")
    user_result = await db.execute(select(User).where(User.id == row.user_id))
    user = user_result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User inactive")
    new_refresh, new_hash = generate_refresh_token()
    await rotate_refresh_token(db, token_hash, new_hash)
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=new_hash,
            device_info=request.headers.get("user-agent", "")[:300],
            ip_address=request.client.host if request.client else None,
            expires_at=RefreshToken.default_expiry(),
        )
    )
    await db.commit()
    return TokenPair(access_token=create_access_token(user.id, user.role),
                     refresh_token=new_refresh)


@router.post("/logout")
async def logout(payload: RefreshRequest, user: User = Depends(get_current_user),
                 token_payload: dict = Depends(get_current_token_payload),
                 db: AsyncSession = Depends(get_db)):
    token_hash = hashlib.sha256(payload.refresh_token.encode()).hexdigest()
    await db.execute(
        delete(RefreshToken).where(
            RefreshToken.token_hash == token_hash, RefreshToken.user_id == user.id
        )
    )
    await db.commit()
    await revoke_access_token(token_payload.get("jti"))
    await audit(db, action="logout", resource="user", user_id=user.id)
    return {"detail": "Logged out"}


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)):
    return user


@router.get("/me/consent", response_model=ConsentOut)
async def get_consent(user: User = Depends(get_current_user)):
    return ConsentOut(consent_given=user.consent_given, consent_date=user.consent_date)


@router.patch("/me/consent", response_model=ConsentOut)
async def update_consent(payload: ConsentUpdate, user: User = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)):
    user.consent_given = payload.consent_given
    user.consent_date = datetime.utcnow()
    await db.commit()
    await audit(db, action="consent_updated", resource="user", user_id=user.id,
                details={"consent_given": payload.consent_given})
    return ConsentOut(consent_given=user.consent_given, consent_date=user.consent_date)


@router.delete("/me")
async def delete_account(user: User = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)):
    """GDPR Article 17 right to erasure: deletes user content, files, vector index, cache, and account."""
    from app.services.gdpr import erase_user_content

    delete_user_namespace("medical", user.id)
    delete_user_namespace("faces", user.id)
    delete_user_index(user.id)
    await cache_delete_pattern(f"vhc:{user.id}:*")
    await revoke_all_user_access_tokens(user.id)

    await erase_user_content(db, user.id)
    await db.delete(user)
    await db.commit()
    return {"detail": "Account and all associated personal data erased"}


@router.patch("/me/password")
async def change_password(payload: PasswordChange, user: User = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)):
    if user.hashed_password and not verify_password(payload.current_password,
                                                    user.hashed_password):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Current password incorrect")
    user.hashed_password = hash_password(payload.new_password)
    # revoke all refresh sessions and active access tokens on password change
    await db.execute(delete(RefreshToken).where(RefreshToken.user_id == user.id))
    await db.commit()
    await revoke_all_user_access_tokens(user.id)
    await audit(db, action="password_change", resource="user", user_id=user.id)
    return {"detail": "Password updated - all sessions revoked"}


# ------------------------------------------------------------------- MFA
@router.post("/me/mfa/setup", response_model=MfaSetupResponse)
async def mfa_setup(user: User = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)):
    secret = pyotp.random_base32()
    user.mfa_secret = secret  # only activated after verify
    await db.commit()
    uri = pyotp.totp.TOTP(secret).provisioning_uri(
        name=user.email or (user.phone or "user"), issuer_name=settings.APP_NAME
    )
    img = qrcode.make(uri)
    buf = BytesIO()
    img.save(buf, format="PNG")
    return MfaSetupResponse(secret=secret,
                            otpauth_url=uri,
                            qr_png_base64=base64.b64encode(buf.getvalue()).decode())


@router.post("/me/mfa/verify")
async def mfa_verify(payload: MfaEnableRequest, user: User = Depends(get_current_user),
                     db: AsyncSession = Depends(get_db)):
    if not user.mfa_secret:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Start MFA setup first")
    totp = pyotp.TOTP(user.mfa_secret)
    if not totp.verify(payload.code, valid_window=1):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid code")
    user.is_mfa_enabled = True
    await db.commit()
    await audit(db, action="mfa_enabled", resource="user", user_id=user.id)
    return {"detail": "MFA enabled"}


@router.delete("/me/mfa")
async def mfa_disable(code: str = Query(...), user: User = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)):
    if not user.is_mfa_enabled or not user.mfa_secret:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "MFA not enabled")
    if not pyotp.TOTP(user.mfa_secret).verify(code, valid_window=1):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid code")
    user.is_mfa_enabled = False
    user.mfa_secret = None
    await db.commit()
    await audit(db, action="mfa_disabled", resource="user", user_id=user.id)
    return {"detail": "MFA disabled"}


# --------------------------------------------------------------- sessions
@router.get("/sessions", response_model=list[SessionOut])
async def list_sessions(user: User = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(
        select(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.is_revoked.is_(False),
               RefreshToken.expires_at > datetime.utcnow())
        .order_by(RefreshToken.created_at.desc())
    )).scalars().all()
    return rows


@router.delete("/sessions/{session_id}")
async def revoke_session(session_id: uuid.UUID, user: User = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(RefreshToken).where(RefreshToken.id == session_id,
                                   RefreshToken.user_id == user.id)
    )
    row = result.scalar_one_or_none()
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found")
    row.is_revoked = True
    await db.commit()
    return {"detail": "Session revoked"}


# ----------------------------------------------------------------- GDPR
@router.get("/export")
async def export_my_data(user: User = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)):
    """GDPR Article 20 data portability: full account export as JSON."""
    from app.services.gdpr import collect_user_data

    data = await collect_user_data(db, user)
    return {"user_id": str(user.id), "exported_at": datetime.utcnow().isoformat(), "data": data}


@router.post("/reindex")
async def reindex(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    count = await index_user_context(db, user.id)
    return {"indexed_documents": count}
