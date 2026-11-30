"""Assistant + dashboard tests (offline AI mode)."""
import pytest
from tests.conftest import register_and_login


@pytest.mark.asyncio
async def test_chat_offline_fallback_streams_and_persists(client):
    headers = await register_and_login(client)
    res = await client.post("/api/v1/assistant/chat", headers=headers,
                            json={"message": "What jeans size should I buy?"})
    assert res.status_code == 200
    assert "text/event-stream" in res.headers["content-type"]
    body = res.text
    assert '"delta"' in body or '"done"' in body
    # conversation persisted
    convs = (await client.get("/api/v1/assistant/conversations",
                              headers=headers)).json()
    assert len(convs) == 1
    msgs = await client.get(
        f"/api/v1/assistant/conversations/{convs[0]['id']}/messages", headers=headers)
    roles = [m["role"] for m in msgs.json()]
    assert roles.count("user") == 1 and roles.count("assistant") == 1


@pytest.mark.asyncio
async def test_prompts_endpoint(client):
    headers = await register_and_login(client)
    res = await client.get("/api/v1/assistant/prompts", headers=headers)
    assert len(res.json()["prompts"]) >= 5


@pytest.mark.asyncio
async def test_dashboard_overview(client):
    headers = await register_and_login(client)
    await client.patch("/api/v1/clone/", headers=headers, json={
        "height_cm": 170, "weight_kg": 60, "chest_cm": 88,
        "waist_cm": 70, "hip_cm": 95})
    await client.post("/api/v1/knowledge/allergies", headers=headers,
                      json={"allergen": "Pollen"})
    dash = await client.get("/api/v1/dashboard/", headers=headers)
    assert dash.status_code == 200
    body = dash.json()
    assert body["clone"]["bmi"] == 20.8
    assert body["clone"]["completeness"] > 0
    assert body["health"]["allergies"] == 1
    assert len(body["measurements_history"]) == 1
    assert isinstance(body["ai_insights"], list)


@pytest.mark.asyncio
async def test_dashboard_insight_flags_incomplete_profile(client):
    headers = await register_and_login(client)
    dash = (await client.get("/api/v1/dashboard/", headers=headers)).json()
    texts = [i["text"] for i in dash["ai_insights"]]
    assert any("Complete your clone profile" in t for t in texts)
