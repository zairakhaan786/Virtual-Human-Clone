"""Knowledge module CRUD + summary tests."""
import pytest
from tests.conftest import register_and_login


@pytest.mark.asyncio
async def test_allergy_crud(client):
    headers = await register_and_login(client)
    create = await client.post("/api/v1/knowledge/allergies", json={
        "allergen": "Peanuts", "severity": "severe",
        "reaction": "anaphylaxis"}, headers=headers)
    assert create.status_code == 201
    item_id = create.json()["id"]

    items = (await client.get("/api/v1/knowledge/allergies", headers=headers)).json()
    assert len(items) == 1

    deleted = await client.delete(f"/api/v1/knowledge/allergies/{item_id}",
                                  headers=headers)
    assert deleted.status_code == 204


@pytest.mark.asyncio
async def test_medication_crud(client):
    headers = await register_and_login(client)
    res = await client.post("/api/v1/knowledge/medications", headers=headers, json={
        "name": "Metformin", "dosage": "500mg", "frequency": "twice daily"})
    assert res.status_code == 201


@pytest.mark.asyncio
async def test_nutrition_log_date_validation(client):
    headers = await register_and_login(client)
    ok = await client.post("/api/v1/knowledge/nutrition-logs", headers=headers, json={
        "logged_date": "2026-08-24", "calories_kcal": 2100, "water_ml": 2500})
    assert ok.status_code == 201
    bad = await client.post("/api/v1/knowledge/nutrition-logs", headers=headers, json={
        "logged_date": "not-a-date", "calories_kcal": 2100})
    assert bad.status_code == 400


@pytest.mark.asyncio
async def test_summary_counts_and_trends(client):
    headers = await register_and_login(client)
    from datetime import date, timedelta
    today = date.today().isoformat()
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    for d in (today, yesterday):
        await client.post("/api/v1/knowledge/sleep-logs", headers=headers, json={
            "sleep_date": d, "duration_hours": 7.5, "quality_score": 8})
        await client.post("/api/v1/knowledge/nutrition-logs", headers=headers, json={
            "logged_date": d, "calories_kcal": 2000, "water_ml": 2200})
    res = await client.get("/api/v1/knowledge/summary", headers=headers)
    body = res.json()
    assert body["counts"]["sleep-logs"] == 2
    assert body["trends_7d"]["avg_sleep_hours"] == 7.5
    assert body["trends_7d"]["avg_calories"] == 2000.0
