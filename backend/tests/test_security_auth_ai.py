"""Security, authentication, storage encryption, GDPR, and OpenAI mocking tests."""
import os
import uuid
from types import SimpleNamespace

import pyotp
import pytest

from app.core.config import get_settings
from app.core.encryption import validate_production_secrets
from app.models.healthcare import MedicalRecord
from app.services import ai as ai_service
from app.services import sms as sms_service
from tests.conftest import REGISTERED_USER, register_and_login


@pytest.mark.asyncio
async def test_logout_and_password_change_revoke_access_immediately(client):
    reg = await client.post("/api/v1/auth/register", json=REGISTERED_USER)
    assert reg.status_code == 201
    tok = reg.json()
    headers = {"Authorization": f"Bearer {tok['access_token']}"}

    assert (await client.get("/api/v1/auth/me", headers=headers)).status_code == 200

    out = await client.post(
        "/api/v1/auth/logout",
        json={"refresh_token": tok["refresh_token"]},
        headers=headers,
    )
    assert out.status_code == 200
    assert (await client.get("/api/v1/auth/me", headers=headers)).status_code == 401

    login2 = await client.post(
        "/api/v1/auth/login",
        json={"email": REGISTERED_USER["email"], "password": REGISTERED_USER["password"]},
    )
    assert login2.status_code == 200
    hdr2 = {"Authorization": f"Bearer {login2.json()['access_token']}"}

    pw_res = await client.patch(
        "/api/v1/auth/me/password",
        json={"current_password": REGISTERED_USER["password"], "new_password": "NewSuperSecure456!"},
        headers=hdr2,
    )
    assert pw_res.status_code == 200
    assert (await client.get("/api/v1/auth/me", headers=hdr2)).status_code == 401

    login3 = await client.post(
        "/api/v1/auth/login",
        json={"email": REGISTERED_USER["email"], "password": "NewSuperSecure456!"},
    )
    assert login3.status_code == 200


@pytest.mark.asyncio
async def test_totp_mfa_lifecycle(client):
    headers = await register_and_login(client)

    setup = await client.post("/api/v1/auth/me/mfa/setup", headers=headers)
    assert setup.status_code == 200
    data = setup.json()
    secret = data["secret"]
    assert "otpauth://totp/" in data["otpauth_url"]
    assert len(data["qr_png_base64"]) > 20

    code = pyotp.TOTP(secret).now()
    enable = await client.post("/api/v1/auth/me/mfa/verify", json={"code": code}, headers=headers)
    assert enable.status_code == 200

    no_mfa = await client.post(
        "/api/v1/auth/login",
        json={"email": REGISTERED_USER["email"], "password": REGISTERED_USER["password"]},
    )
    assert no_mfa.status_code == 401
    assert no_mfa.headers.get("X-MFA-Required") == "true"

    with_mfa = await client.post(
        "/api/v1/auth/login",
        json={
            "email": REGISTERED_USER["email"],
            "password": REGISTERED_USER["password"],
            "totp_code": pyotp.TOTP(secret).now(),
        },
    )
    assert with_mfa.status_code == 200

    disable = await client.delete(
        f"/api/v1/auth/me/mfa?code={pyotp.TOTP(secret).now()}",
        headers=headers,
    )
    assert disable.status_code == 200


@pytest.mark.asyncio
async def test_phone_otp_bruteforce_lockout_and_prod_sms_guard(client, monkeypatch):
    from app.modules.auth import router as auth_router

    settings = get_settings()
    monkeypatch.setattr(auth_router, "generate_otp", lambda length=6: "123456")

    sent = await client.post("/api/v1/auth/otp/send", json={"phone": "+15550109999"})
    assert sent.status_code == 200

    for _ in range(settings.OTP_MAX_ATTEMPTS):
        bad = await client.post(
            "/api/v1/auth/otp/verify",
            json={"phone": "+15550109999", "code": "000000"},
        )
        assert bad.status_code == 401

    locked = await client.post(
        "/api/v1/auth/otp/verify",
        json={"phone": "+15550109999", "code": "123456"},
    )
    assert locked.status_code == 429

    # Fresh OTP succeeds with matching code
    assert (await client.post("/api/v1/auth/otp/send", json={"phone": "+15550108888"})).status_code == 200
    ok = await client.post(
        "/api/v1/auth/otp/verify",
        json={"phone": "+15550108888", "code": "123456"},
    )
    assert ok.status_code == 200
    assert ok.json()["access_token"]

    # Production guard rejects unconfigured SMS instead of logging plaintext OTP
    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "TWILIO_ACCOUNT_SID", "")
    assert await sms_service.send_sms("+15550107777", "Secret OTP 999999") is False


@pytest.mark.asyncio
async def test_consent_endpoints_and_oauth_flows(client, monkeypatch):
    headers = await register_and_login(client)
    c_get = await client.get("/api/v1/auth/me/consent", headers=headers)
    assert c_get.status_code == 200
    assert c_get.json()["consent_given"] is True

    c_patch = await client.patch(
        "/api/v1/auth/me/consent",
        json={"consent_given": False},
        headers=headers,
    )
    assert c_patch.status_code == 200
    assert c_patch.json()["consent_given"] is False

    # OAuth returns 501 when credentials are not configured
    settings = get_settings()
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "")
    monkeypatch.setattr(settings, "APPLE_CLIENT_ID", "")
    assert (await client.get("/api/v1/auth/google")).status_code == 501
    assert (await client.post("/api/v1/auth/google/callback", json={"code": "abc"})).status_code == 501
    assert (
        await client.post(
            "/api/v1/auth/apple/callback",
            json={"code": "abc", "redirect_uri": "https://app.example.com/auth/apple"},
        )
    ).status_code == 501

    # Mocked Google exchange succeeds when configured
    from app.modules.auth import router as auth_router

    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-google-client-id")

    async def fake_google_exchange(code: str) -> dict:
        assert code == "valid-code"
        return {
            "sub": "google-sub-001",
            "email": "oauth.user@example.com",
            "name": "OAuth User",
            "picture": None,
        }

    monkeypatch.setattr(auth_router, "_google_exchange", fake_google_exchange)
    cb = await client.post("/api/v1/auth/google/callback", json={"code": "valid-code"})
    assert cb.status_code == 200
    assert cb.json()["access_token"]


@pytest.mark.asyncio
async def test_encrypted_face_medical_storage_isolation_and_erasure(client, tmp_path, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))

    hdr_a = await register_and_login(client)
    me_a = (await client.get("/api/v1/auth/me", headers=hdr_a)).json()["id"]

    reg_b = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "bob@example.com",
            "password": "SuperSecure123!",
            "full_name": "Bob",
            "consent_given": True,
        },
    )
    assert reg_b.status_code == 201
    hdr_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    png_bytes = b"\x89PNG\r\n\x1a\n" + b"secret-face-pixels" * 4
    face_res = await client.post(
        "/api/v1/clone/face-photo",
        files={"file": ("face.png", png_bytes, "image/png")},
        headers=hdr_a,
    )
    assert face_res.status_code == 200

    pdf_bytes = b"%PDF-1.4\nHemoglobin 14.2 g/dL\n"
    med_res = await client.post(
        "/api/v1/healthcare/records",
        data={"title": "Lab Panel", "record_type": "blood_report"},
        files={"file": ("lab.pdf", pdf_bytes, "application/pdf")},
        headers=hdr_a,
    )
    assert med_res.status_code == 201
    med_id = med_res.json()["id"]

    # Encrypted on disk (neither raw magic bytes nor plaintext payload visible)
    stored_files = [
        os.path.join(root, f)
        for root, _, files in os.walk(tmp_path)
        for f in files
    ]
    assert len(stored_files) == 2
    for fp in stored_files:
        raw = open(fp, "rb").read()
        assert not raw.startswith(b"\x89PNG")
        assert not raw.startswith(b"%PDF")
        assert b"secret-face-pixels" not in raw
        assert b"Hemoglobin" not in raw

    # Cross-user download blocked
    assert (await client.get(f"/api/v1/healthcare/records/{med_id}/file", headers=hdr_a)).content == pdf_bytes
    assert (await client.get(f"/api/v1/healthcare/records/{med_id}/file", headers=hdr_b)).status_code == 404

    # Oversized face photo upload rejected with 413
    monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE_MB", 0)
    oversize = await client.post(
        "/api/v1/clone/face-photo",
        files={"file": ("big.png", b"x" * 100, "image/png")},
        headers=hdr_a,
    )
    assert oversize.status_code == 413

    # GDPR full erasure deletes storage blobs for faces and medical records
    erased = await client.delete("/api/v1/auth/me", headers=hdr_a)
    assert erased.status_code == 200
    assert (await client.get("/api/v1/auth/me", headers=hdr_a)).status_code == 401
    assert not any(os.path.exists(fp) for fp in stored_files)
    assert not (tmp_path / "faces" / me_a).exists()
    assert not (tmp_path / "medical" / me_a).exists()


@pytest.mark.asyncio
async def test_security_headers_readiness_and_production_secret_guard(client, monkeypatch):
    health = await client.get("/health")
    assert health.status_code == 200
    assert health.headers.get("X-Content-Type-Options") == "nosniff"
    assert health.headers.get("X-Frame-Options") == "DENY"
    assert health.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"
    assert health.headers.get("X-Request-ID")

    ready = await client.get("/ready")
    assert ready.status_code in (200, 503)
    assert "checks" in ready.json()
    assert set(ready.json()["checks"].keys()) == {"database", "redis", "chroma"}

    settings = get_settings()
    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "ENCRYPTION_KEY", "")
    with pytest.raises(RuntimeError):
        validate_production_secrets()

    monkeypatch.setattr(settings, "ENCRYPTION_KEY", "x" * 44)
    monkeypatch.setattr(settings, "SECRET_KEY", "change-me-in-production")
    with pytest.raises(RuntimeError):
        validate_production_secrets()


@pytest.mark.asyncio
async def test_mocked_openai_streaming_and_safe_error_fallback(client, monkeypatch):
    headers = await register_and_login(client)
    settings = get_settings()
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test-fake-key-1234567890")

    class FakeOkModel:
        async def astream(self, _messages):
            yield SimpleNamespace(content="Chunk 1 ")
            yield SimpleNamespace(content="Chunk 2")

    monkeypatch.setattr(ai_service, "get_chat_model", lambda **kwargs: FakeOkModel())
    res = await client.post(
        "/api/v1/assistant/chat",
        json={"message": "What size jacket fits me?"},
        headers=headers,
    )
    assert res.status_code == 200
    assert "Chunk 1 " in res.text
    assert "Chunk 2" in res.text

    convs = (await client.get("/api/v1/assistant/conversations", headers=headers)).json()
    assert len(convs) == 1
    msgs = (
        await client.get(f"/api/v1/assistant/conversations/{convs[0]['id']}/messages", headers=headers)
    ).json()
    assert any(m["role"] == "assistant" and "Chunk 1 Chunk 2" in m["content"] for m in msgs)

    class FakeBrokenModel:
        async def astream(self, _messages):
            raise RuntimeError("Upstream error for key sk-test-fake-key-1234567890")
            yield  # pragma: no cover

    monkeypatch.setattr(ai_service, "get_chat_model", lambda **kwargs: FakeBrokenModel())
    res_err = await client.post(
        "/api/v1/assistant/chat",
        json={"message": "Explain my medical blood report", "conversation_id": convs[0]["id"]},
        headers=headers,
    )
    assert res_err.status_code == 200
    assert "sk-test-fake-key-1234567890" not in res_err.text
    assert "clinician" in res_err.text.lower() or "doctor" in res_err.text.lower()


@pytest.mark.asyncio
async def test_mocked_openai_medical_summary_keeps_non_diagnostic_disclaimer(monkeypatch):
    from app.modules.healthcare import service as hc_service

    settings = get_settings()
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test-fake-key-999")

    async def fake_complete(system_prompt: str, user_prompt: str) -> str:
        assert "not medical advice" in system_prompt.lower()
        return "Hemoglobin is listed at 14.0 g/dL, typically within adult reference range."

    monkeypatch.setattr(hc_service, "complete_llm", fake_complete)

    class DummyDB:
        def add(self, _obj):
            pass

        async def commit(self):
            pass

    rec = MedicalRecord(
        id=uuid.uuid4(),
        user_id=uuid.uuid4(),
        record_type="blood_report",
        title="CBC Report",
        file_path_encrypted="",
        file_name="cbc.pdf",
        file_size_bytes=42,
        mime_type="application/pdf",
    )
    out = await hc_service.generate_summary(rec, b"%PDF-1.4\nHemoglobin 14.0 g/dL", DummyDB())
    assert "Hemoglobin" in (out.ai_summary or "")
    assert "ai_disclaimer" in (out.extracted_data or {})
    assert "not a medical diagnosis" in out.ai_summary.lower()
