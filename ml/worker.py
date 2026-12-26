"""
Persistent JSON-lines ML inference worker invoked by the Node.js backend.
Loads trained scikit-learn models from ml/artifacts/ once and answers prediction requests over stdin/stdout.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

BASE_DIR = Path(__file__).resolve().parent
ARTIFACT_DIR = BASE_DIR / "artifacts"


def load_bundle():
    meta_path = ARTIFACT_DIR / "model_metadata.json"
    health_path = ARTIFACT_DIR / "health_classifier.joblib"
    fault_path = ARTIFACT_DIR / "fault_classifier.joblib"
    anomaly_path = ARTIFACT_DIR / "anomaly_detector.joblib"

    for p in (meta_path, health_path, fault_path, anomaly_path):
        if not p.exists():
            raise FileNotFoundError(f"Missing ML artifact: {p}. Run `python ml/train.py` first.")

    metadata = json.loads(meta_path.read_text(encoding="utf-8"))
    health_model = joblib.load(health_path)
    fault_model = joblib.load(fault_path)
    anomaly_model = joblib.load(anomaly_path)
    return metadata, health_model, fault_model, anomaly_model


def compute_health_score(status_probs: dict[str, float], is_anomaly: bool) -> int:
    """
    Convert calibrated RandomForest class probabilities into a 0-100 health score.
    healthy -> ~95, warning -> ~62, critical -> ~22, with mild anomaly adjustment.
    """
    raw = (
        status_probs.get("healthy", 0.0) * 95.0
        + status_probs.get("warning", 0.0) * 60.0
        + status_probs.get("critical", 0.0) * 20.0
    )
    if is_anomaly and status_probs.get("healthy", 0.0) > 0.5:
        raw -= 8.0
    return int(np.clip(round(raw), 5, 99))


def main() -> None:
    metadata, health_model, fault_model, anomaly_model = load_bundle()
    features = metadata["features"]

    # Signal readiness to Node parent process
    sys.stdout.write(json.dumps({"type": "ready", "modelVersion": metadata["modelVersion"]}) + "\n")
    sys.stdout.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            reading = req.get("reading", {})

            row_df = pd.DataFrame(
                [{feat: float(reading[feat]) for feat in features}],
                columns=features,
            )

            status_proba_arr = health_model.predict_proba(row_df)[0]
            status_probs = {
                str(cls): round(float(prob), 4)
                for cls, prob in zip(health_model.classes_, status_proba_arr)
            }
            predicted_status = max(status_probs, key=status_probs.get)
            status_confidence = float(status_probs[predicted_status])

            fault_proba_arr = fault_model.predict_proba(row_df)[0]
            fault_probs = {
                str(cls): round(float(prob), 4)
                for cls, prob in zip(fault_model.classes_, fault_proba_arr)
            }
            predicted_fault = max(fault_probs, key=fault_probs.get)
            fault_confidence = float(fault_probs[predicted_fault])

            iso_pred = int(anomaly_model.predict(row_df)[0])  # -1 anomaly, 1 normal
            iso_raw = float(anomaly_model.decision_function(row_df)[0])  # higher = more normal
            anomaly_score = round(float(np.clip(-iso_raw + 0.5, 0.0, 1.0)), 4)
            is_anomaly = iso_pred == -1

            health_score = compute_health_score(status_probs, is_anomaly)

            result = {
                "id": req_id,
                "ok": True,
                "prediction": {
                    "modelVersion": metadata["modelVersion"],
                    "datasetSource": metadata["datasetSource"],
                    "predictedStatus": predicted_status,
                    "predictedFault": predicted_fault,
                    "healthScore": health_score,
                    "confidence": round(max(status_confidence, fault_confidence) * 100, 1),
                    "statusConfidence": round(status_confidence * 100, 1),
                    "faultConfidence": round(fault_confidence * 100, 1),
                    "anomalyScore": anomaly_score,
                    "isAnomaly": is_anomaly,
                    "statusProbabilities": status_probs,
                    "faultProbabilities": fault_probs,
                    "featureImportances": metadata["featureImportances"],
                },
            }
        except Exception as exc:
            result = {"id": req_id, "ok": False, "error": str(exc)}

        sys.stdout.write(json.dumps(result) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
