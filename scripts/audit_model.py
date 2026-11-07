"""Read-only audit of the bundled dataset and trusted model."""
import csv
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend import server

rows = labeled = age_conflicts = sex_conflicts = missing = 0
with (ROOT / "backend" / "heart_dataset.csv").open(newline="", encoding="utf-8") as stream:
    reader = csv.reader(stream)
    header = next(reader)
    for row in reader:
        rows += 1
        missing += sum(not value for value in row)
        if row[13] not in ("0", "0.0", "1", "1.0"):
            continue
        labeled += 1
        age_conflicts += bool(row[0] and row[15] and float(row[0]) != float(row[15]))
        sex_conflicts += bool(row[1] and row[16] and (float(row[1]) == 1) != (row[16] == "Male"))

assert server.load_model()
steps = server.model.named_steps
report = {
    "dataset_rows": rows,
    "dataset_columns": len(header),
    "clinical_target_rows": labeled,
    "clinical_lifestyle_age_conflicts_among_labeled": age_conflicts,
    "clinical_sex_lifestyle_gender_conflicts_among_labeled": sex_conflicts,
    "missing_cells": missing,
    "model_input_features": len(server.FEATURE_NAMES),
    "features_after_imputation": len(steps["scaler"].mean_),
    "columns_empty_during_fit": [server.FEATURE_NAMES[i] for i, value in enumerate(steps["imputer"].statistics_) if value != value],
    "scaler_fit_samples": int(steps["scaler"].n_samples_seen_),
    "forest_trees": len(steps["clf"].estimators_),
    "classes": server.model.classes_.tolist(),
    "clinically_validated": False,
    "note": "Dataset conflicts are direct observations. A row-wise merge of unrelated populations is a hypothesis, not established provenance."
}
destination = ROOT / "test_reports" / "model_audit.json"
destination.write_text(json.dumps(report, indent=2), encoding="utf-8")
print(json.dumps(report, indent=2))
