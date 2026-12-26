"""
Train RootNet predictive maintenance ML models from a physics-grounded synthetic dataset
(used because no real OEM/OBD dataset was present in the repository).

Outputs:
  - ml/data/vehicle_telemetry.csv
  - ml/artifacts/health_classifier.joblib
  - ml/artifacts/fault_classifier.joblib
  - ml/artifacts/anomaly_detector.joblib
  - ml/artifacts/model_metadata.json
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from sklearn.model_selection import train_test_split

SEED = 42
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
ARTIFACT_DIR = BASE_DIR / "artifacts"

FEATURES = [
    "temperature_c",
    "vibration_mms",
    "rpm",
    "pressure_bar",
    "voltage_v",
    "coolant_flow_lpm",
]

STATUS_LABELS = ["healthy", "warning", "critical"]
FAULT_LABELS = [
    "none",
    "battery_thermal",
    "coolant_restriction",
    "powertrain_vibration",
    "pressure_drop",
    "sensor_drift",
]


def generate_synthetic_telemetry(n_samples: int = 6000) -> pd.DataFrame:
    """
    Generate labeled EV/hybrid vehicle telemetry across realistic operating modes.
    Explicitly labeled as synthetic physics-based data for transparency.
    """
    rng = np.random.default_rng(SEED)

    # Class distribution mirrors realistic monitored fleet conditions with enough rare faults
    fault_probs = [0.50, 0.11, 0.11, 0.11, 0.09, 0.08]
    faults = rng.choice(FAULT_LABELS, size=n_samples, p=fault_probs)

    rows = []
    for fault in faults:
        if fault == "none":
            temp = rng.normal(38, 6)
            vib = rng.normal(1.8, 0.5)
            rpm = rng.normal(2800, 650)
            pres = rng.normal(3.2, 0.25)
            volt = rng.normal(398, 6)
            coolant = rng.normal(12.5, 1.3)
            status = "healthy"
        elif fault == "battery_thermal":
            severe = rng.random() < 0.55
            temp = rng.normal(86 if severe else 66, 7)
            vib = rng.normal(2.6 if severe else 2.1, 0.6)
            rpm = rng.normal(3200, 750)
            pres = rng.normal(3.1, 0.3)
            volt = rng.normal(358 if severe else 376, 9)
            coolant = rng.normal(9.5 if severe else 10.8, 1.4)
            status = "critical" if (severe and temp > 76) or volt < 365 else "warning"
        elif fault == "coolant_restriction":
            severe = rng.random() < 0.45
            temp = rng.normal(78 if severe else 63, 6)
            vib = rng.normal(2.2, 0.5)
            rpm = rng.normal(3000, 700)
            pres = rng.normal(2.1 if severe else 2.55, 0.3)
            volt = rng.normal(390, 7)
            coolant = rng.normal(4.8 if severe else 7.4, 1.1)
            status = "critical" if coolant < 5.6 and temp > 72 else "warning"
        elif fault == "powertrain_vibration":
            severe = rng.random() < 0.5
            temp = rng.normal(60 if severe else 50, 7)
            vib = rng.normal(7.8 if severe else 5.0, 1.1)
            rpm = rng.normal(4600 if severe else 3900, 800)
            pres = rng.normal(3.0, 0.3)
            volt = rng.normal(392, 8)
            coolant = rng.normal(11.2, 1.3)
            status = "critical" if vib > 6.8 else "warning"
        elif fault == "pressure_drop":
            severe = rng.random() < 0.45
            temp = rng.normal(54, 8)
            vib = rng.normal(3.1 if severe else 2.5, 0.7)
            rpm = rng.normal(3300, 700)
            pres = rng.normal(1.25 if severe else 1.95, 0.25)
            volt = rng.normal(393, 7)
            coolant = rng.normal(9.8, 1.5)
            status = "critical" if pres < 1.45 else "warning"
        else:  # sensor_drift
            temp = rng.normal(49, 14)
            vib = rng.normal(3.6, 1.2)
            rpm = rng.normal(2400, 1100)
            pres = rng.normal(2.7, 0.65)
            volt = rng.normal(384, 14)
            coolant = rng.normal(10.5, 2.2)
            status = "warning" if rng.random() < 0.78 else "critical"

        # Add slight realistic measurement noise
        rows.append(
            {
                "temperature_c": round(float(np.clip(temp, 5, 130)), 2),
                "vibration_mms": round(float(np.clip(vib, 0.2, 18)), 2),
                "rpm": round(float(np.clip(rpm, 0, 9000)), 0),
                "pressure_bar": round(float(np.clip(pres, 0.2, 6.0)), 2),
                "voltage_v": round(float(np.clip(volt, 280, 440)), 2),
                "coolant_flow_lpm": round(float(np.clip(coolant, 0.5, 22)), 2),
                "status": status,
                "fault_category": fault,
            }
        )

    return pd.DataFrame(rows)


def train() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)

    df = generate_synthetic_telemetry(6000)
    dataset_path = DATA_DIR / "vehicle_telemetry.csv"
    df.to_csv(dataset_path, index=False)

    X = df[FEATURES]
    y_status = df["status"]
    y_fault = df["fault_category"]

    X_train, X_test, ys_train, ys_test, yf_train, yf_test = train_test_split(
        X, y_status, y_fault, test_size=0.2, random_state=SEED, stratify=y_fault
    )

    health_model = RandomForestClassifier(
        n_estimators=180,
        max_depth=14,
        min_samples_leaf=2,
        random_state=SEED,
        class_weight="balanced",
        n_jobs=-1,
    )
    health_model.fit(X_train, ys_train)

    fault_model = RandomForestClassifier(
        n_estimators=200,
        max_depth=16,
        min_samples_leaf=2,
        random_state=SEED,
        class_weight="balanced",
        n_jobs=-1,
    )
    fault_model.fit(X_train, yf_train)

    # Fit IsolationForest only on healthy operating points so deviations look anomalous
    healthy_train = X_train[ys_train == "healthy"]
    anomaly_model = IsolationForest(
        n_estimators=150,
        contamination=0.05,
        random_state=SEED,
        n_jobs=-1,
    )
    anomaly_model.fit(healthy_train)

    status_preds = health_model.predict(X_test)
    fault_preds = fault_model.predict(X_test)

    status_acc = float(accuracy_score(ys_test, status_preds))
    status_f1 = float(f1_score(ys_test, status_preds, average="macro"))
    fault_acc = float(accuracy_score(yf_test, fault_preds))
    fault_f1 = float(f1_score(yf_test, fault_preds, average="macro"))

    joblib.dump(health_model, ARTIFACT_DIR / "health_classifier.joblib")
    joblib.dump(fault_model, ARTIFACT_DIR / "fault_classifier.joblib")
    joblib.dump(anomaly_model, ARTIFACT_DIR / "anomaly_detector.joblib")

    feature_importances = {
        feat: round(float(imp), 4)
        for feat, imp in zip(FEATURES, fault_model.feature_importances_)
    }

    metadata = {
        "modelVersion": "rf-v1.0.0",
        "trainedAt": datetime.now(timezone.utc).isoformat(),
        "datasetSource": "synthetic_physics_based",
        "datasetNotice": (
            "No real OEM/OBD dataset was present in this repository. "
            "Models were trained on a physics-grounded synthetic dataset (6,000 samples). "
            "Retrain ml/train.py on real vehicle telemetry before production deployment."
        ),
        "datasetPath": "ml/data/vehicle_telemetry.csv",
        "totalSamples": int(len(df)),
        "trainSamples": int(len(X_train)),
        "testSamples": int(len(X_test)),
        "features": FEATURES,
        "statusClasses": list(health_model.classes_),
        "faultClasses": list(fault_model.classes_),
        "metrics": {
            "statusAccuracy": round(status_acc, 4),
            "statusMacroF1": round(status_f1, 4),
            "faultAccuracy": round(fault_acc, 4),
            "faultMacroF1": round(fault_f1, 4),
            "statusConfusionMatrix": confusion_matrix(
                ys_test, status_preds, labels=list(health_model.classes_)
            ).tolist(),
            "faultConfusionMatrix": confusion_matrix(
                yf_test, fault_preds, labels=list(fault_model.classes_)
            ).tolist(),
        },
        "featureImportances": feature_importances,
        "statusReport": classification_report(ys_test, status_preds, output_dict=True),
    }

    meta_path = ARTIFACT_DIR / "model_metadata.json"
    meta_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    print(f"[ml/train] Saved dataset to {dataset_path} ({len(df)} rows)")
    print(f"[ml/train] Status accuracy={status_acc:.4f}, macro_f1={status_f1:.4f}")
    print(f"[ml/train] Fault accuracy={fault_acc:.4f}, macro_f1={fault_f1:.4f}")
    print(f"[ml/train] Saved artifacts and metadata to {ARTIFACT_DIR}")


if __name__ == "__main__":
    train()
