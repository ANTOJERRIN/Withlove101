r"""Exercise the built product over real HTTP with an isolated disposable database.

Run: .venv\Scripts\python.exe scripts\verify_product.py
No provider calls or changes to the user's application database are made.
"""
import json
import os
from pathlib import Path
import re
import socket
import sys
import tempfile
import threading
import time
import uuid
from unittest.mock import patch

import httpx

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = dict(age=45, sex=0, cp=0, trestbps=120, chol=200, fbs=0,
              restecg=0, thalach=160, exang=0, oldpeak=0, slope=0, ca=0,
              thal=0, gender=0, bmi=24, daily_steps=8000, sleep_hours=7.5,
              water_intake_l=2, calories_consumed=2000, smoker=0, alcohol=0,
              resting_hr=72, systolic_bp=120, diastolic_bp=80,
              cholesterol_level=200, family_history=0, disease_risk=0)


def verify():
    if not (ROOT / "frontend/build/index.html").is_file():
        raise RuntimeError("Build the frontend first: npm.cmd --prefix frontend run build")
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    checks = []
    with tempfile.TemporaryDirectory(prefix="withlove-check-") as directory:
        env = {**os.environ, "WITHLOVE_DB_PATH": str(Path(directory) / "check.sqlite3"),
               "WITHLOVE_SECURE_COOKIE": "false", "OPENAI_API_KEY": "", "EMERGENT_LLM_KEY": ""}
        with patch.dict(os.environ, env):
            import uvicorn
            sys.path.insert(0, str(ROOT))
            from backend import server
            webserver = uvicorn.Server(uvicorn.Config(server.app, host="127.0.0.1", port=port, log_level="error"))
            worker = threading.Thread(target=webserver.run, daemon=True)
            worker.start()
            try:
                with httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=30) as client:
                    deadline = time.monotonic() + 120
                    while True:
                        if not worker.is_alive():
                            raise RuntimeError("Verification server failed to start; inspect dependencies and model.")
                        try:
                            response = client.get("/api/ready")
                            if response.status_code == 200:
                                break
                        except httpx.TransportError:
                            pass
                        if time.monotonic() > deadline:
                            raise RuntimeError("Verification server did not become ready within 120 seconds.")
                        time.sleep(.2)

                    def request(method, path, status=200, **kwargs):
                        response = client.request(method, path, **kwargs)
                        assert response.status_code == status, f"{method} {path}: expected {status}, received {response.status_code}"
                        if path.startswith("/api/"):
                            assert response.headers.get("cache-control") == "no-store"
                        return response

                    page = request("GET", "/")
                    for asset in re.findall(r'(?:src|href)="(/static/[^\"]+)"', page.text):
                        assert "immutable" in request("GET", asset).headers["cache-control"]
                    request("GET", "/favicon.svg")
                    assert "withlove-theme" in request("GET", "/theme-init.js").text
                    request("GET", "/Heart.glb")
                    assert "frame-ancestors 'none'" in page.headers["content-security-policy"]
                    checks.append("Built frontend, JavaScript, CSS, favicon, heart asset and security headers")
                    assert request("GET", "/api/").json()["status"] == "ok"
                    assert request("GET", "/api/health").json()["model_loaded"]
                    fields = request("GET", "/api/feature-info").json()
                    assert len(fields["clinical_features"]) + len(fields["lifestyle_features"]) == 26
                    guest = request("POST", "/api/predict", json=SAMPLE).json()
                    assert guest["saved"] is False and 0 <= guest["probability"] <= 100
                    request("GET", "/api/assessments", status=401)
                    request("POST", "/api/predict", status=422, json={**SAMPLE, "age": 0})
                    checks.append("Real-model guest assessment, schema, invalid inputs and private journal access")
                    credentials = {"email": f"check-{uuid.uuid4().hex}@example.test", "password": uuid.uuid4().hex}
                    registration = request("POST", "/api/auth/register", status=201, json=credentials)
                    assert "HttpOnly" in registration.headers["set-cookie"]
                    assert request("GET", "/api/auth/me").json()["user"]["email"] == credentials["email"]
                    submission_headers = {"Idempotency-Key": "verification-submission-001"}
                    saved = request("POST", "/api/predict", json=SAMPLE, headers=submission_headers).json()
                    assert saved["saved"]
                    assert request("POST", "/api/predict", json=SAMPLE, headers=submission_headers).json() == saved
                    request("POST", "/api/predict", status=409, json={**SAMPLE, "age": 46}, headers=submission_headers)
                    journal = request("GET", "/api/assessments?limit=10&offset=0").json()
                    assert journal["total"] == 1 and journal["items"][0]["result"]["id"] == saved["id"]
                    assert journal["items"][0]["health_data"]["sex"] == 0
                    request("POST", "/api/auth/logout")
                    request("GET", "/api/assessments", status=401)
                    request("POST", "/api/auth/login", json=credentials)
                    assert request("GET", "/api/assessments").json()["total"] == 1
                    checks.append("Registration, cookie session, saved report snapshot, duplicate retry protection, logout and login persistence")
                    chat = request("POST", "/api/chat", json={"message": "Explain my score"}).json()
                    assert chat["mode"] == "educational" and chat["response"]
                    request("POST", "/api/chat", status=403, json={"message": "Hello"}, headers={"Origin": "https://untrusted.example"})
                    request("DELETE", "/api/assessments/" + saved["id"])
                    assert request("GET", "/api/assessments").json()["total"] == 0
                    request("POST", "/api/predict", json=SAMPLE)
                    request("DELETE", "/api/auth/account")
                    assert request("GET", "/api/auth/me").json()["user"] is None
                    request("POST", "/api/auth/login", status=401, json=credentials)
                    checks.append("Educational chat, origin protection, entry deletion and account cascade deletion")
            finally:
                webserver.should_exit = True
                worker.join(timeout=15)
                if worker.is_alive():
                    raise RuntimeError("Verification server did not shut down cleanly.")
    print(json.dumps({"status": "passed", "checks": checks, "database": "temporary; removed", "ai_provider": "disabled for verification"}, indent=2))


if __name__ == "__main__":
    verify()
