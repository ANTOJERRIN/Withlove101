"""Bounded local smoke benchmark. Run against a disposable/local instance."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import statistics
import time
import requests

SAMPLE = dict(age=45,sex=0,cp=0,trestbps=120,chol=200,fbs=0,restecg=0,
              thalach=160,exang=0,oldpeak=0,slope=0,ca=0,thal=0,gender=0,
              bmi=24,daily_steps=8000,sleep_hours=7.5,water_intake_l=2,
              calories_consumed=2000,smoker=0,alcohol=0,resting_hr=72,
              systolic_bp=120,diastolic_bp=80,cholesterol_level=200,
              family_history=0,disease_risk=0)


def percentile(values, fraction):
    ordered = sorted(values)
    position = (len(ordered) - 1) * fraction
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    return ordered[lower] + (position - lower) * (ordered[upper] - ordered[lower])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    args = parser.parse_args()
    def timed_prediction(_):
        start = time.perf_counter()
        response = requests.post(args.url + "/api/predict", json=SAMPLE, timeout=20)
        response.raise_for_status()
        return (time.perf_counter() - start) * 1000, response.json()["probability"]
    serial = [timed_prediction(i) for i in range(15)]
    with ThreadPoolExecutor(max_workers=8) as pool:
        parallel = list(pool.map(timed_prediction, range(8)))
    def check(_):
        start = time.perf_counter()
        requests.get(args.url + "/api/health", timeout=20).raise_for_status()
        return (time.perf_counter() - start) * 1000
    with ThreadPoolExecutor(max_workers=8) as pool:
        health = list(pool.map(check, range(16)))
    serial_times = [v[0] for v in serial]
    report = {
        "prediction_requests": len(serial),
        "prediction_ms_median": round(statistics.median(serial_times), 2),
        "prediction_ms_p95": round(percentile(serial_times, .95), 2),
        "concurrent_predictions": len(parallel),
        "prediction_concurrency": 8,
        "concurrent_prediction_ms_median": round(statistics.median(v[0] for v in parallel), 2),
        "deterministic_scores": len({v[1] for v in serial + parallel}) == 1,
        "example_score": serial[0][1],
        "health_requests": len(health),
        "health_concurrency": 8,
        "health_ms_median": round(statistics.median(health), 2),
        "note": "Local loopback measurements, not a sustained-load or production capacity guarantee."
    }
    destination = Path("test_reports/workload.json")
    destination.parent.mkdir(exist_ok=True)
    destination.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
