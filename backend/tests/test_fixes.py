"""Tests verifying fixes for GDPR export, account erasure, password persistence,
size recommendation contract, and knowledge summary caching."""
import pytest
from tests.conftest import REGISTERED_USER, register_and_login


@pytest.mark.asyncio
async def test_export_strips_sensitive_columns(client):
    headers = await register_and_login(client)
    res = await client.get("/api/v1/auth/export", headers=headers)
    assert res.status_code == 200
    data = res.json()["data"]
    assert "profile" in data
    assert "hashed_password" not in data["profile"]
    assert "mfa_secret" not in data["profile"]
    assert data["profile"]["email"] == REGISTERED_USER["email"]


@pytest.mark.asyncio
async def test_delete_account_gdpr(client):
    user_payload = {
        "email": "gdpr_delete@example.com",
        "password": "Password123!",
        "consent_given": True,
    }
    reg = await client.post("/api/v1/auth/register", json=user_payload)
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Delete account
    del_res = await client.delete("/api/v1/auth/me", headers=headers)
    assert del_res.status_code == 200
    assert "erased" in del_res.json()["detail"].lower()

    # Verify user cannot login
    login_res = await client.post("/api/v1/auth/login", json={
        "email": user_payload["email"],
        "password": user_payload["password"],
    })
    assert login_res.status_code == 401


@pytest.mark.asyncio
async def test_size_recommendation_contract(client):
    headers = await register_and_login(client)
    await client.patch("/api/v1/clone/", json={
        "height_cm": 180, "weight_kg": 75, "chest_cm": 100,
        "waist_cm": 85, "hip_cm": 100, "foot_size_eu": 43,
    }, headers=headers)

    # Route is GET-only; POST must fail with 405 Method Not Allowed
    post_res = await client.post("/api/v1/clone/size-recommendation", headers=headers)
    assert post_res.status_code == 405

    # GET must succeed and based_on must be a dictionary
    get_res = await client.get("/api/v1/clone/size-recommendation", headers=headers)
    assert get_res.status_code == 200
    data = get_res.json()
    assert isinstance(data["based_on"], dict)
    assert "chest_cm" in data["based_on"]
    assert "waist_cm" in data["based_on"]


@pytest.mark.asyncio
async def test_password_change_persists(client):
    user_payload = {
        "email": "pwchange@example.com",
        "password": "InitialPassword123!",
        "consent_given": True,
    }
    reg = await client.post("/api/v1/auth/register", json=user_payload)
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Change password
    new_pw = "NewPassword456!"
    change_res = await client.patch("/api/v1/auth/me/password", json={
        "current_password": user_payload["password"],
        "new_password": new_pw,
    }, headers=headers)
    assert change_res.status_code == 200

    # Old password fails
    old_login = await client.post("/api/v1/auth/login", json={
        "email": user_payload["email"],
        "password": user_payload["password"],
    })
    assert old_login.status_code == 401

    # New password succeeds
    new_login = await client.post("/api/v1/auth/login", json={
        "email": user_payload["email"],
        "password": new_pw,
    })
    assert new_login.status_code == 200


@pytest.mark.asyncio
async def test_knowledge_summary_cached(client):
    headers = await register_and_login(client)
    res = await client.get("/api/v1/knowledge/summary", headers=headers)
    assert res.status_code == 200
    body = res.json()
    assert "counts" in body
    assert "trends_7d" in body

    # Second call hits cache
    res2 = await client.get("/api/v1/knowledge/summary", headers=headers)
    assert res2.status_code == 200
    assert res2.json() == body
