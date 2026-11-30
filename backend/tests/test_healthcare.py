"""Healthcare module tests: encrypted upload, listing, deletion, trends."""
import io

import pytest
import app.modules.healthcare.storage as storage
from tests.conftest import register_and_login

def _stored_file(tmp_path) -> str:
    """Find the single encrypted file in the test upload dir."""
    import glob

    matches = glob.glob(str(tmp_path / "medical" / "*" / "*.enc"))
    assert len(matches) == 1
    return matches[0]



@pytest.mark.asyncio
async def test_pdf_upload_rejected_type(client):
    headers = await register_and_login(client)
    res = await client.post(
        "/api/v1/healthcare/records",
        headers=headers,
        files={"file": ("malware.exe", b"MZ...", "application/x-msdownload")},
        data={"title": "bad", "record_type": "other"},
    )
    assert res.status_code in (400, 422)


@pytest.mark.asyncio
async def test_upload_encrypts_at_rest(client, tmp_path, monkeypatch):
    monkeypatch.setattr(storage.settings, "UPLOAD_DIR", str(tmp_path))

    headers = await register_and_login(client)
    pdf_bytes = b"%PDF-1.4 fake report content"
    res = await client.post(
        "/api/v1/healthcare/records",
        headers=headers,
        files={"file": ("blood_report.pdf", io.BytesIO(pdf_bytes), "application/pdf")},
        data={"title": "Blood Panel August", "record_type": "blood_report",
              "report_date": "2026-08-01"},
    )
    assert res.status_code == 201, res.text

    # stored bytes on disk must NOT contain the plaintext
    from app.core.encryption import decrypt_bytes

    path = _stored_file(tmp_path)
    with open(path, "rb") as fh:
        raw = fh.read()
    assert b"fake report content" not in raw
    assert decrypt_bytes(raw) == pdf_bytes

    # download round-trip
    listed = await client.get("/api/v1/healthcare/records", headers=headers)
    rec = listed.json()[0]
    dl = await client.get(f"/api/v1/healthcare/records/{rec['id']}/file",
                          headers=headers)
    assert dl.status_code == 200
    assert dl.content == pdf_bytes


@pytest.mark.asyncio
async def test_lab_value_extraction_fallback(client, tmp_path, monkeypatch):
    """No AI key -> deterministic extraction still parses values."""
    monkeypatch.setattr(storage.settings, "UPLOAD_DIR", str(tmp_path))
    headers = await register_and_login(client)

    report_text = (
        "COMPLETE BLOOD COUNT\nHemoglobin: 15.2 g/dL\nWBC: 6.8\n"
        "Platelets: 250\nFasting Glucose: 112 mg/dL\nHDL: 38 mg/dL\nLDL: 150\n"
    )
    res = await client.post(
        "/api/v1/healthcare/records",
        headers=headers,
        files={"file": ("lab.pdf", io.BytesIO(report_text.encode()), "application/pdf")},
        data={"title": "Annual labs", "record_type": "blood_report"},
    )
    assert res.status_code == 201
    record = res.json()
    extracted = record.get("extracted_data") or {}
    values = extracted.get("values", {})
    assert abs(values.get("hemoglobin", 0) - 15.2) < 0.01
    flags = extracted.get("flags", {})
    assert flags.get("glucose") == "high"
    assert flags.get("hdl") == "low"

    trend = await client.get("/api/v1/healthcare/trends/hemoglobin", headers=headers)
    assert trend.status_code == 200
    assert len(trend.json()) == 1


@pytest.mark.asyncio
async def test_delete_record_removes_file(client, tmp_path, monkeypatch):
    import os

    monkeypatch.setattr(storage.settings, "UPLOAD_DIR", str(tmp_path))
    headers = await register_and_login(client)
    res = await client.post(
        "/api/v1/healthcare/records",
        headers=headers,
        files={"file": ("x.png", io.BytesIO(b"\x89PNG fake"), "image/png")},
        data={"title": "X-ray", "record_type": "xray"},
    )
    rec = res.json()
    path = _stored_file(tmp_path)
    assert os.path.exists(path)
    delete = await client.delete(f"/api/v1/healthcare/records/{rec['id']}",
                                 headers=headers)
    assert delete.status_code == 204
    assert not os.path.exists(path)


@pytest.mark.asyncio
async def test_records_are_user_scoped(client, tmp_path, monkeypatch):
    monkeypatch.setattr(storage.settings, "UPLOAD_DIR", str(tmp_path))
    h1 = await register_and_login(client)

    reg2 = await client.post("/api/v1/auth/register", json={
        "email": "other@example.com", "password": "Password123!",
        "consent_given": True})
    h2 = {"Authorization": f"Bearer {reg2.json()['access_token']}"}

    up = await client.post(
        "/api/v1/healthcare/records", headers=h1,
        files={"file": ("r.pdf", io.BytesIO(b"%PDF secret"), "application/pdf")},
        data={"title": "private", "record_type": "other"})
    rec_id = up.json()["id"]

    forbidden = await client.get(f"/api/v1/healthcare/records/{rec_id}", headers=h2)
    assert forbidden.status_code == 404
