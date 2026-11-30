"""Auth schemas."""
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator


class RegisterRequest(BaseModel):
    email: EmailStr | None = None
    phone: str | None = Field(None, pattern=r"^\+?[1-9]\d{7,14}$")
    password: str | None = Field(None, min_length=8, max_length=128)
    full_name: str | None = Field(None, max_length=200)
    consent_given: bool

    @model_validator(mode="after")
    def validate_identifier(self):
        if not self.email and not self.phone:
            raise ValueError("email or phone is required")
        if self.email and not self.password:
            raise ValueError("password is required with email registration")
        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: str
    totp_code: str | None = Field(None, min_length=6, max_length=8)


class OtpRequest(BaseModel):
    phone: str = Field(pattern=r"^\+?[1-9]\d{7,14}$")


class OtpVerifyRequest(OtpRequest):
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class GoogleCallbackRequest(BaseModel):
    code: str


class AppleCallbackRequest(BaseModel):
    code: str
    redirect_uri: str


class RefreshRequest(BaseModel):
    refresh_token: str


class PasswordChange(BaseModel):
    current_password: str = ""
    new_password: str = Field(min_length=8, max_length=128)


class MfaEnableRequest(BaseModel):
    code: str = Field(min_length=6, max_length=8)


class MfaSetupResponse(BaseModel):
    secret: str
    otpauth_url: str
    qr_png_base64: str


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str | None
    phone: str | None
    full_name: str | None
    avatar_url: str | None
    role: str
    auth_provider: str
    is_active: bool
    is_verified: bool
    is_mfa_enabled: bool
    consent_given: bool
    created_at: datetime
    last_login_at: datetime | None


class SessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    device_info: str | None
    ip_address: str | None
    created_at: datetime
    expires_at: datetime


class ConsentUpdate(BaseModel):
    consent_given: bool


class ConsentOut(BaseModel):
    consent_given: bool
    consent_date: datetime | None
