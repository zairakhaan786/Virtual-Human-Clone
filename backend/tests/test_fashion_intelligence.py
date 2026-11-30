"""Tests for multi-currency, brand comparison, affordability ML, retail analytics,
virtual try-on, healthcare imaging safety/metrics, assistant context, and DB URL normalization."""
import io

from PIL import Image
import pytest

from app.db.base import normalize_db_url
from tests.conftest import register_and_login


def test_normalize_db_url():
    assert normalize_db_url("postgres://u:p@host:5432/db") == "postgresql+asyncpg://u:p@host:5432/db"
    assert normalize_db_url("postgresql://u:p@host:5432/db") == "postgresql+asyncpg://u:p@host:5432/db"
    assert normalize_db_url("sqlite+aiosqlite:///./test.db") == "sqlite+aiosqlite:///./test.db"


@pytest.mark.asyncio
async def test_currency_rates_and_conversion(client):
    rates_res = await client.get("/api/v1/fashion/currency/rates")
    assert rates_res.status_code == 200
    rates_body = rates_res.json()
    assert rates_body["base"] == "INR"
    for code in ("INR", "USD", "EUR", "GBP", "CAD"):
        assert code in rates_body["rates"]
        assert code in rates_body["symbols"]

    for target in ("USD", "EUR", "GBP", "CAD", "INR"):
        conv_res = await client.get(
            "/api/v1/fashion/currency/convert",
            params={"amount_inr": 5000, "target": target},
        )
        assert conv_res.status_code == 200
        conv = conv_res.json()
        assert conv["base_amount_inr"] == 5000.0
        assert conv["target_currency"] == target
        assert conv["converted_amount"] > 0


@pytest.mark.asyncio
async def test_brand_comparison_and_clone_sizing(client):
    headers = await register_and_login(client)
    await client.patch(
        "/api/v1/clone/",
        json={
            "height_cm": 176,
            "weight_kg": 72,
            "chest_cm": 98,
            "waist_cm": 82,
            "hip_cm": 96,
            "shoulder_width_cm": 45,
        },
        headers=headers,
    )

    res = await client.get(
        "/api/v1/fashion/brands/compare",
        params={"currency": "USD", "max_budget_inr": 5000},
        headers=headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["currency"] == "USD"
    assert body["symbol"] == "$"
    assert body["recommended_top_size"] == "M"
    assert len(body["brand_summaries"]) >= 3
    assert len(body["items"]) >= 3
    assert all(item["price_inr"] <= 5000 for item in body["items"])
    assert all(item["currency"] == "USD" and item["price"] < item["price_inr"] for item in body["items"])


@pytest.mark.asyncio
async def test_affordability_prediction_ml(client):
    headers = await register_and_login(client)
    res = await client.post(
        "/api/v1/fashion/affordability",
        json={
            "monthly_budget_inr": 8000,
            "item_price_inr": 1500,
            "purchases_per_year": 8,
            "currency": "USD",
        },
        headers=headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["predicted_tier"] in ("budget", "mid", "premium", "luxury")
    assert body["verdict"] == "comfortable"
    assert body["budget_share_pct"] == 18.8
    assert body["currency"] == "USD"
    assert len(body["recommended_brands"]) >= 2


@pytest.mark.asyncio
async def test_retail_analytics_and_rules_integration(client):
    headers = await register_and_login(client)
    await client.put(
        "/api/v1/fashion/preferences",
        json={"brands": ["Zara", "Uniqlo"], "budget_tier": "mid", "favorite_colors": ["olive"]},
        headers=headers,
    )
    await client.post(
        "/api/v1/fashion/wardrobe",
        json={"name": "Merino Sweater", "category": "tops", "brand": "Uniqlo", "size": "M", "fit_rating": 5},
        headers=headers,
    )

    res = await client.get("/api/v1/fashion/analytics", params={"currency": "EUR"}, headers=headers)
    assert res.status_code == 200
    body = res.json()
    assert body["currency"] == "EUR"
    assert body["wardrobe_summary"]["total_items"] == 1
    assert body["wardrobe_summary"]["avg_fit_rating"] == 5.0
    assert len(body["budget_vs_spending"]) == 6
    assert len(body["brand_popularity"]) >= 5
    assert body["rules_analyzed"] >= 1000
    assert len(body["trending_items"]) >= 3


@pytest.mark.asyncio
async def test_virtual_try_on_simulation(client):
    headers = await register_and_login(client)
    await client.patch(
        "/api/v1/clone/",
        json={
            "height_cm": 175,
            "chest_cm": 96,
            "waist_cm": 80,
            "hip_cm": 96,
            "shoulder_width_cm": 44,
            "skin_tone": "olive",
        },
        headers=headers,
    )

    res = await client.post(
        "/api/v1/fashion/try-on",
        json={"category": "tops", "size": "M", "fit_profile": "regular", "color": "emerald"},
        headers=headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert 15 <= body["fit_score"] <= 100
    assert body["recommended_size"] == "M"
    assert "olive" in body["skin_tone_harmony"].lower()
    assert len(body["zones"]) == 3
    assert all(z["measured"] is True for z in body["zones"])
    assert body["avatar_overlay"]["color"] == "emerald"


@pytest.mark.asyncio
async def test_healthcare_imaging_metrics_and_clinical_disclaimer(client):
    headers = await register_and_login(client)
    img = Image.new("L", (160, 120), color=128)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)

    res = await client.post(
        "/api/v1/healthcare/records",
        data={
            "title": "Right Knee X-ray",
            "record_type": "xray",
            "description": "Routine orthopedic check",
        },
        files={"file": ("knee_xray.png", buf.getvalue(), "image/png")},
        headers=headers,
    )
    assert res.status_code == 201, res.text
    rec = res.json()
    assert "knees" in (rec["body_locations"] or [])
    metrics = rec["extracted_data"]["image_metrics"]
    assert metrics["width_px"] == 160
    assert metrics["height_px"] == 120
    assert metrics["is_grayscale_scan"] is True
    assert "not a medical diagnosis" in rec["extracted_data"]["ai_disclaimer"].lower()
    assert "not a medical diagnosis" in rec["ai_summary"].lower()


@pytest.mark.asyncio
async def test_assistant_includes_fashion_and_wardrobe_context(client):
    headers = await register_and_login(client)
    await client.put(
        "/api/v1/fashion/preferences",
        json={"favorite_colors": ["navy"], "brands": ["Uniqlo"], "budget_tier": "mid"},
        headers=headers,
    )
    await client.post(
        "/api/v1/fashion/wardrobe",
        json={"name": "Oxford Shirt", "category": "tops", "brand": "Uniqlo", "size": "M"},
        headers=headers,
    )

    res = await client.post(
        "/api/v1/assistant/chat",
        json={"message": "What should I wear from my wardrobe?"},
        headers=headers,
    )
    assert res.status_code == 200
    assert "data:" in res.text
    assert "Fashion AI" in res.text or "FASHION PROFILE" in res.text

    convs = await client.get("/api/v1/assistant/conversations", headers=headers)
    assert convs.status_code == 200
    assert len(convs.json()) == 1
