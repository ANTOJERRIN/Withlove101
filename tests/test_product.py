"""Offline API integration tests: real bundled model, temporary accounts and database."""
import json
import time
from pathlib import Path
from unittest.mock import AsyncMock

import numpy as np
import pytest
from fastapi.testclient import TestClient
from backend import server


SAMPLE = dict(age=45, sex=0, cp=0, trestbps=120, chol=200, fbs=0,
              restecg=0, thalach=160, exang=0, oldpeak=0, slope=0, ca=0,
              thal=0, gender=0, bmi=24, daily_steps=8000, sleep_hours=7.5,
              water_intake_l=2, calories_consumed=2000, smoker=0, alcohol=0,
              resting_hr=72, systolic_bp=120, diastolic_bp=80,
              cholesterol_level=200, family_history=0, disease_risk=0)


@pytest.fixture(scope="module")
def real_model():
    assert server.load_model(), "The bundled model must load for real-model tests."
    return server.model


@pytest.fixture
def client(tmp_path, monkeypatch, real_model):
    monkeypatch.setattr(server, "DB_PATH", tmp_path / "test.sqlite3")
    monkeypatch.setattr(server, "model", real_model)
    monkeypatch.setattr(server, "load_model", lambda: True)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("EMERGENT_LLM_KEY", raising=False)
    server.rate_buckets.clear()
    with TestClient(server.app) as session:
        yield session


def account(client, email="first@example.test"):
    response = client.post("/api/auth/register", json={"email": email, "password": "test-password-123"})
    assert response.status_code == 201, response.text
    return response


def test_real_prediction_contract_and_guest_privacy(client, real_model):
    import pandas as pd
    response = client.post("/api/predict", json=SAMPLE)
    assert response.status_code == 200, response.text
    body = response.json()
    values = {**SAMPLE, "age.1": SAMPLE["age"], "cholesterol": SAMPLE["cholesterol_level"]}
    frame = pd.DataFrame([[values[k] for k in server.FEATURE_NAMES]], columns=server.FEATURE_NAMES)
    expected = real_model.predict_proba(frame)[0, list(real_model.classes_).index(server.MODEL_CLASS)]
    assert body["probability"] == round(float(expected) * 100, 2)
    assert body["risk_level"] == server.classify_risk(body["probability"] / 100)
    assert body["clinically_validated"] is False
    assert body["saved"] is False
    with server.database() as conn:
        assert conn.execute("SELECT COUNT(*) FROM assessments").fetchone()[0] == 0


def test_class_selection_uses_label_and_preserves_zero(client, monkeypatch):
    captured = {}
    class Model:
        classes_ = np.array([1, 0])
        def predict_proba(self, frame):
            captured.update(frame.iloc[0].to_dict())
            return np.array([[.825, .175]])
    monkeypatch.setattr(server, "model", Model())
    response = client.post("/api/predict", json=SAMPLE)
    assert response.json()["probability"] == 82.5
    for key in ("sex", "gender", "oldpeak", "slope", "thal", "daily_steps", "water_intake_l"):
        payload = {**SAMPLE, key: 0}
        assert client.post("/api/predict", json=payload).status_code == 200
        assert captured[key] == 0


@pytest.mark.parametrize("score,band", [(0,"low"),(.4,"low"),(.4001,"moderate"),(.7,"moderate"),(.7001,"high"),(1,"high")])
def test_display_band_boundaries(score, band):
    assert server.classify_risk(score) == band


@pytest.mark.parametrize("updates", [{"age": 17}, {"sex": 2}, {"oldpeak": -1}, {"sleep_hours": 25}, {"daily_steps": 1.5}, {"systolic_bp": 70, "diastolic_bp": 90}, {"unknown": 1}])
def test_invalid_inputs_rejected(client, updates):
    assert client.post("/api/predict", json={**SAMPLE, **updates}).status_code == 422


def test_missing_fields_never_defaulted(client):
    payload = SAMPLE.copy(); del payload["age"]
    assert client.post("/api/predict", json=payload).status_code == 422


def test_model_failure_never_fabricates_result(client, monkeypatch):
    monkeypatch.setattr(server, "model", None)
    assert client.get("/api/health").json()["status"] == "degraded"
    assert client.post("/api/predict", json=SAMPLE).status_code == 503


def test_account_journal_ownership_logout_and_deletion(client):
    response = account(client)
    assert "HttpOnly" in response.headers["set-cookie"]
    assert "SameSite=lax" in response.headers["set-cookie"]
    owner_cookie = client.cookies.get(server.COOKIE)
    result = client.post("/api/predict", json=SAMPLE).json()
    assert result["saved"] is True
    listing = client.get("/api/assessments").json()
    assert listing["total"] == 1
    assert listing["items"][0]["health_data"]["sex"] == 0
    first_id = result["id"]
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/assessments").status_code == 401
    account(client, "second@example.test")
    assert client.get("/api/assessments").json()["total"] == 0
    assert client.delete("/api/assessments/" + first_id).status_code == 404
    assert client.delete("/api/auth/account").status_code == 200
    assert client.get("/api/auth/me").json()["user"] is None
    # Old signed-out session is invalid even if its cookie is replayed.
    client.cookies.set(server.COOKIE, owner_cookie)
    assert client.get("/api/auth/me").json()["user"] is None
    client.cookies.clear()
    assert client.post("/api/auth/login", json={"email":"first@example.test", "password":"test-password-123"}).status_code == 200
    assert client.delete("/api/assessments/" + first_id).status_code == 200
    assert client.get("/api/assessments").json()["total"] == 0
    client.post("/api/predict", json=SAMPLE)
    assert client.delete("/api/auth/account").status_code == 200
    with server.database() as conn:
        assert conn.execute("SELECT COUNT(*) FROM assessments").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 0


def test_duplicate_email_bad_login_and_password_hash(client):
    account(client)
    assert client.post("/api/auth/register", json={"email":" FIRST@example.test ", "password":"test-password-123"}).status_code == 409
    assert client.post("/api/auth/login", json={"email":"first@example.test", "password":"incorrect-password"}).status_code == 401
    with server.database() as conn:
        stored = conn.execute("SELECT password_hash FROM users").fetchone()[0]
    assert "test-password-123" not in stored and ":" in stored


def test_session_expiry(client):
    account(client)
    with server.database() as conn:
        conn.execute("UPDATE sessions SET expires_at=?", (time.time() - 1,))
    assert client.get("/api/assessments").status_code == 401


def test_chat_honest_mode_and_emergency_guidance(client):
    response = client.post("/api/chat", json={"message":"Explain my result"}).json()
    assert response["mode"] == "educational"
    assert "not been verified" in response["response"]
    emergency = client.post("/api/chat", json={"message":"I have chest pain"}).json()
    assert "emergency services" in emergency["response"]
    assert emergency["sources"][0]["url"].startswith("https://www.heart.org/")
    assert client.post("/api/chat", json={"message":"   "}).status_code == 422
    assert client.post("/api/chat", json={"message":"a" * 2001}).status_code == 422


def test_ai_history_context_opt_in_and_error(client, monkeypatch):
    import openai
    calls = []
    async def create(**kwargs):
        calls.append(kwargs)
        from types import SimpleNamespace
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="A bounded educational answer."))])
    class AI:
        def __init__(self, **kwargs):
            from types import SimpleNamespace
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=create))
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
    monkeypatch.setenv("OPENAI_API_KEY", "test-key-not-real")
    monkeypatch.setattr(openai, "AsyncOpenAI", AI)
    body = {"message":"Explain", "history":[{"role":"user","content":"Earlier question"}], "health_context":{"marker":"PRIVATE_HEALTH"}}
    assert client.post("/api/chat", json=body).json()["mode"] == "ai"
    assert "PRIVATE_HEALTH" not in calls[-1]["messages"][0]["content"]
    assert calls[-1]["messages"][1]["content"] == "Earlier question"
    assert client.post("/api/chat", json={**body,"share_context":True}).status_code == 200
    assert "PRIVATE_HEALTH" in calls[-1]["messages"][0]["content"]
    async def broken(**kwargs): raise RuntimeError("private upstream credentials")
    monkeypatch.setattr(AI, "__aenter__", AsyncMock(side_effect=RuntimeError("private upstream credentials")))
    error = client.post("/api/chat", json=body)
    assert error.status_code == 503
    assert "private upstream" not in error.text


def test_origin_size_rate_limit_and_no_cache(client):
    assert client.post("/api/chat", json={"message":"Hello"}, headers={"Origin":"https://evil.example"}).status_code == 403
    assert client.post("/api/chat", content="x" * 65537).status_code == 413
    response = client.get("/api/health")
    assert response.headers["cache-control"] == "no-store"
    for _ in range(30):
        assert client.post("/api/chat", json={"message":"Hello"}).status_code == 200
    assert client.post("/api/chat", json={"message":"Hello"}).status_code == 429


def test_pagination_validation_and_schema(client):
    account(client)
    assert client.get("/api/assessments?limit=0").status_code == 422
    assert client.get("/api/assessments?offset=-1").status_code == 422
    schema = client.get("/api/feature-info").json()
    assert len(schema["clinical_features"]) + len(schema["lifestyle_features"]) == 26
