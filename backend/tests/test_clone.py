"""Clone, timeline and size-engine tests."""
import pytest
from tests.conftest import register_and_login


@pytest.mark.asyncio
async def test_clone_get_creates_default(client):
    headers = await register_and_login(client)
    res = await client.get("/api/v1/clone/", headers=headers)
    assert res.status_code == 200
    body = res.json()
    assert body["body_type"] == "unknown"
    assert body["version"] == 1


@pytest.mark.asyncio
async def test_clone_update_derives_bmi_and_versions(client):
    headers = await register_and_login(client)
    res = await client.patch("/api/v1/clone/", json={
        "display_name": "Maya", "gender": "female",
        "height_cm": 170, "weight_kg": 60,
        "chest_cm": 88, "waist_cm": 70, "hip_cm": 95}, headers=headers)
    assert res.status_code == 200
    body = res.json()
    assert body["bmi"] == 20.8
    assert body["version"] == 2
    assert body["profile_completeness"] > 30

    # second update bumps version again and records history
    res2 = await client.patch("/api/v1/clone/", json={"weight_kg": 58}, headers=headers)
    assert res2.json()["version"] == 3

    hist = await client.get("/api/v1/clone/measurements/history", headers=headers)
    snapshots = hist.json()
    assert len(snapshots) == 2
    weights = [s["weight_kg"] for s in snapshots]
    assert 60 in weights and 58 in weights


@pytest.mark.asyncio
async def test_validation_rejects_bad_measurements(client):
    headers = await register_and_login(client)
    res = await client.patch("/api/v1/clone/", json={"height_cm": 9999}, headers=headers)
    assert res.status_code == 422


@pytest.mark.asyncio
async def test_size_recommendation(client):
    headers = await register_and_login(client)
    await client.patch("/api/v1/clone/", json={
        "height_cm": 175, "weight_kg": 72, "chest_cm": 96,
        "waist_cm": 82, "hip_cm": 97, "foot_size_eu": 42}, headers=headers)
    res = await client.get("/api/v1/clone/size-recommendation", headers=headers)
    body = res.json()
    assert res.status_code == 200
    assert body["top_size"] == "M"
    assert body["bottom_size"] == "M"
    assert body["shoe_size_us"] == 8.5


@pytest.mark.asyncio
async def test_timeline_records_events_and_summary(client):
    headers = await register_and_login(client)
    await client.patch("/api/v1/clone/", json={"height_cm": 170, "weight_kg": 60},
                       headers=headers)
    events = await client.get("/api/v1/timeline/", headers=headers)
    items = events.json()["items"]
    assert len(items) >= 1
    assert items[0]["category"] in ("clone", "weight")
    if items[0].get("changes"):
        change = items[0]["changes"]
        assert any("old" in v and "new" in v for v in change.values())

    summary = await client.get("/api/v1/timeline/summary", headers=headers)
    assert summary.status_code == 200
    assert summary.json()["total"] >= 1


@pytest.mark.asyncio
async def test_weight_change_categorized_as_weight_event(client):
    headers = await register_and_login(client)
    await client.patch("/api/v1/clone/", json={"height_cm": 170, "weight_kg": 60},
                       headers=headers)
    await client.patch("/api/v1/clone/", json={"weight_kg": 63}, headers=headers)
    events = (await client.get("/api/v1/timeline/?category=weight",
                               headers=headers)).json()["items"]
    assert any("eight" in e["title"] or e["category"] == "weight" for e in events)
