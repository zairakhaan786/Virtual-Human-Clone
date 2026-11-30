"""Fashion module tests: preferences, wardrobe, sizes, outfit engine."""
import pytest
from tests.conftest import register_and_login


@pytest.mark.asyncio
async def test_preferences_upsert(client):
    headers = await register_and_login(client)
    res = await client.put("/api/v1/fashion/preferences", headers=headers, json={
        "favorite_colors": ["emerald", "black"],
        "brands": ["Zara", "Uniqlo"],
        "style_vibes": ["minimal", "streetwear"],
        "budget_tier": "mid"})
    assert res.status_code == 200

    got = (await client.get("/api/v1/fashion/preferences", headers=headers)).json()
    assert got["favorite_colors"] == ["emerald", "black"]
    # upsert keeps single row semantics - update again
    await client.put("/api/v1/fashion/preferences", headers=headers, json={
        "budget_tier": "premium"})
    prefs_list = (await client.get("/api/v1/fashion/preferences", headers=headers)).json()
    assert prefs_list["budget_tier"] == "premium"


@pytest.mark.asyncio
async def test_wardrobe_crud(client):
    headers = await register_and_login(client)
    add = await client.post("/api/v1/fashion/wardrobe", headers=headers, json={
        "name": "Black tee", "category": "tshirt", "color": "black",
        "fit_rating": 5, "is_favorite": True})
    assert add.status_code == 201
    item_id = add.json()["id"]
    items = (await client.get("/api/v1/fashion/wardrobe", headers=headers)).json()
    assert len(items) == 1
    deleted = await client.delete(f"/api/v1/fashion/wardrobe/{item_id}", headers=headers)
    assert deleted.status_code == 204


@pytest.mark.asyncio
async def test_sizes_require_measurements(client):
    headers = await register_and_login(client)
    res = await client.get("/api/v1/fashion/sizes", headers=headers)
    assert res.status_code == 400


@pytest.mark.asyncio
async def test_outfit_recommendation_offline(client):
    """Works with zero AI and zero clone data - rule-based engine."""
    headers = await register_and_login(client)
    res = await client.post("/api/v1/fashion/outfit-recommendation",
                            headers=headers, json={"occasion": "casual"})
    body = res.json()
    assert res.status_code == 200
    assert len(body["outfits"]) >= 1
    outfit = body["outfits"][0]
    assert outfit["pieces"]
    assert any(p["type"] == "top" for p in outfit["pieces"])
    assert body["season"] in ("winter", "spring", "summer", "autumn")


@pytest.mark.asyncio
async def test_outfit_uses_measurements_when_present(client):
    headers = await register_and_login(client)
    await client.patch("/api/v1/clone/", headers=headers, json={
        "height_cm": 165, "weight_kg": 55, "chest_cm": 84,
        "waist_cm": 66, "hip_cm": 92, "body_type": "pear"})
    res = await client.post("/api/v1/fashion/outfit-recommendation",
                            headers=headers, json={})
    body = res.json()
    assert "XS" in str(body) or body["size_advice"] != ""
