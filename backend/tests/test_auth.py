"""Auth flow tests: register, login, refresh rotation, MFA, sessions."""
import pytest
from tests.conftest import REGISTERED_USER, register_and_login


@pytest.mark.asyncio
async def test_register_requires_consent(client):
    res = await client.post("/api/v1/auth/register", json={
        "email": "noconsent@example.com", "password": "Password123!", "consent_given": False})
    assert res.status_code == 400
    assert "consent" in res.json()["detail"].lower()


@pytest.mark.asyncio
async def test_register_and_me(client):
    headers = await register_and_login(client)
    me = await client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == REGISTERED_USER["email"]
    assert me.json()["role"] == "user"


@pytest.mark.asyncio
async def test_duplicate_email_rejected(client):
    await register_and_login(client)
    dup = {**REGISTERED_USER}
    res = await client.post("/api/v1/auth/register", json=dup)
    assert res.status_code == 409


@pytest.mark.asyncio
async def test_login_wrong_password(client):
    await register_and_login(client)
    res = await client.post("/api/v1/auth/login", json={
        "email": REGISTERED_USER["email"], "password": "WrongPass999"})
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_refresh_rotation(client):
    reg = await client.post("/api/v1/auth/register", json=REGISTERED_USER)
    old_refresh = reg.json()["refresh_token"]
    res = await client.post("/api/v1/auth/refresh",
                            json={"refresh_token": old_refresh})
    assert res.status_code == 200
    new_refresh = res.json()["refresh_token"]
    assert new_refresh != old_refresh
    # old token must now be revoked (rotation)
    replay = await client.post("/api/v1/auth/refresh", json={"refresh_token": old_refresh})
    assert replay.status_code == 401


@pytest.mark.asyncio
async def test_mfa_setup_and_enable(client):
    headers = await register_and_login(client)
    setup = await client.post("/api/v1/auth/me/mfa/setup", headers=headers)
    assert setup.status_code == 200
    body = setup.json()
    assert body["secret"] and body["qr_png_base64"]

    import pyotp
    code = pyotp.TOTP(body["secret"]).now()
    verify = await client.post("/api/v1/auth/me/mfa/verify",
                               json={"code": code}, headers=headers)
    assert verify.status_code == 200

    # login now demands a TOTP code
    login_no_otp = await client.post("/api/v1/auth/login", json={
        "email": REGISTERED_USER["email"], "password": REGISTERED_USER["password"]})
    assert login_no_otp.status_code == 401
    login_with_otp = await client.post("/api/v1/auth/login", json={
        "email": REGISTERED_USER["email"],
        "password": REGISTERED_USER["password"],
        "totp_code": pyotp.TOTP(body["secret"]).now()})
    assert login_with_otp.status_code == 200


@pytest.mark.asyncio
async def test_sessions_listed_and_revocable(client):
    headers = await register_and_login(client)
    sessions = await client.get("/api/v1/auth/sessions", headers=headers)
    assert sessions.status_code == 200
    sid = sessions.json()[0]["id"]
    revoke = await client.delete(f"/api/v1/auth/sessions/{sid}", headers=headers)
    assert revoke.status_code == 200


@pytest.mark.asyncio
async def test_unauthenticated_blocked(client):
    res = await client.get("/api/v1/clone/")
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_gdpr_export(client):
    headers = await register_and_login(client)
    export = await client.get("/api/v1/auth/export", headers=headers)
    assert export.status_code == 200
    assert "profile" in export.json()["data"]
