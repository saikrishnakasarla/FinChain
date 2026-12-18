import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report
from sklearn.model_selection import train_test_split

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR.parent / "data" / "05_loan_applications.csv"
MODEL_PATH = BASE_DIR / "risk_model.joblib"
METRICS_PATH = BASE_DIR / "model_metrics.json"

FEATURES = [
    "annual_income",
    "employment_years",
    "existing_emi",
    "emi_to_income_ratio",
    "loan_to_income_ratio",
    "disposable_after_emi",
    "cibil_score",
    "past_defaults",
    "debt_to_income_ratio",
    "credit_utilization",
    "avg_6m_balance",
    "savings_rate_6m",
    "bounced_cheques_6m",
    "requested_amount",
    "requested_tenure_months",
]

PROTECTED_ATTRIBUTES_EXCLUDED = ["gender", "age"]
TARGET = "risk_level"


def train():
    if not DATA_PATH.exists():
        raise FileNotFoundError(f"Dataset not found at {DATA_PATH}")

    df = pd.read_csv(DATA_PATH)

    # Compute annual_income strictly from monthly_income * 12 as required
    df["annual_income"] = pd.to_numeric(df["monthly_income"], errors="coerce").fillna(0.0) * 12.0

    for col in FEATURES:
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0.0)

    df = df.dropna(subset=[TARGET]).copy()
    X = df[FEATURES]
    y = df[TARGET].astype(str)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    model = RandomForestClassifier(
        n_estimators=250,
        max_depth=10,
        min_samples_split=4,
        min_samples_leaf=2,
        class_weight="balanced",
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)

    y_pred = model.predict(X_test)
    accuracy = float(accuracy_score(y_test, y_pred))
    report = classification_report(y_test, y_pred, output_dict=True, zero_division=0)

    feature_importances = {
        feat: round(float(imp), 6)
        for feat, imp in sorted(
            zip(FEATURES, model.feature_importances_),
            key=lambda item: item[1],
            reverse=True,
        )
    }

    artifact = {
        "model": model,
        "features": FEATURES,
        "classes": [str(c) for c in model.classes_],
        "protected_attributes_excluded": PROTECTED_ATTRIBUTES_EXCLUDED,
    }
    joblib.dump(artifact, MODEL_PATH)

    metrics = {
        "model_type": "RandomForestClassifier",
        "dataset_rows": int(len(df)),
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "accuracy": round(accuracy, 4),
        "classes": [str(c) for c in model.classes_],
        "features": FEATURES,
        "protected_attributes_excluded": PROTECTED_ATTRIBUTES_EXCLUDED,
        "feature_importances": feature_importances,
        "classification_report": report,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "disclaimer": (
            "HACKATHON DEMO — Model trained on synthetic data only. "
            "Protected attributes (gender, age) are strictly excluded."
        ),
    }

    with open(METRICS_PATH, "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    print(f"Trained RandomForestClassifier on {len(df)} rows.")
    print(f"Test Accuracy: {accuracy:.4f}")
    print(f"Model saved to: {MODEL_PATH}")
    print(f"Metrics saved to: {METRICS_PATH}")


if __name__ == "__main__":
    train()
