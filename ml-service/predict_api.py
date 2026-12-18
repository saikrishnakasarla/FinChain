import json
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd
import shap
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "risk_model.joblib"
METRICS_PATH = BASE_DIR / "model_metrics.json"

FEATURE_LABELS: Dict[str, str] = {
    "annual_income": "Annual Income (INR)",
    "employment_years": "Employment Tenure (Years)",
    "existing_emi": "Existing Monthly EMI (INR)",
    "emi_to_income_ratio": "Total EMI-to-Income Ratio",
    "loan_to_income_ratio": "Loan-to-Annual-Income Ratio",
    "disposable_after_emi": "Disposable Monthly Income After EMI (INR)",
    "cibil_score": "CIBIL Credit Score",
    "past_defaults": "Past Credit Defaults",
    "debt_to_income_ratio": "Debt-to-Income Ratio",
    "credit_utilization": "Credit Limit Utilization Ratio",
    "avg_6m_balance": "6-Month Average Bank Balance (INR)",
    "savings_rate_6m": "6-Month Average Savings Rate",
    "bounced_cheques_6m": "Bounced Cheques (Last 6 Months)",
    "requested_amount": "Requested Loan Amount (INR)",
    "requested_tenure_months": "Requested Tenure (Months)",
}

DISCLAIMER = (
    "HACKATHON DEMO — All data is synthetic. AI risk scores and SHAP explanations "
    "are for demonstration only, not real credit or underwriting decisions."
)

app = FastAPI(
    title="FinChain Forge 2K26 — Explainable AI Credit Risk Service",
    version="1.0.0",
    description="RandomForest + SHAP TreeExplainer API for transparent credit risk assessment.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PredictionRequest(BaseModel):
    annual_income: Optional[float] = Field(default=None, ge=0)
    monthly_income: Optional[float] = Field(default=None, ge=0)
    monthly_expenses: Optional[float] = Field(default=0.0, ge=0)
    employment_years: float = Field(default=0.0, ge=0)
    existing_emi: float = Field(default=0.0, ge=0)
    emi_to_income_ratio: Optional[float] = Field(default=None)
    loan_to_income_ratio: Optional[float] = Field(default=None)
    disposable_after_emi: Optional[float] = Field(default=None)
    cibil_score: float = Field(default=650.0, ge=300, le=900)
    past_defaults: float = Field(default=0.0, ge=0)
    debt_to_income_ratio: float = Field(default=0.3, ge=0)
    credit_utilization: float = Field(default=0.3, ge=0)
    avg_6m_balance: float = Field(default=25000.0)
    savings_rate_6m: float = Field(default=0.15)
    bounced_cheques_6m: float = Field(default=0.0, ge=0)
    requested_amount: float = Field(default=100000.0, gt=0)
    requested_tenure_months: float = Field(default=24.0, gt=0)


model_artifact: Optional[Dict[str, Any]] = None
explainer: Optional[shap.TreeExplainer] = None
model_metrics: Dict[str, Any] = {}


def load_artifacts() -> None:
    global model_artifact, explainer, model_metrics
    if not MODEL_PATH.exists():
        raise RuntimeError(
            f"Trained model not found at {MODEL_PATH}. Run train_model.py first."
        )
    model_artifact = joblib.load(MODEL_PATH)
    explainer = shap.TreeExplainer(model_artifact["model"])
    if METRICS_PATH.exists():
        with open(METRICS_PATH, "r", encoding="utf-8") as f:
            model_metrics = json.load(f)


@app.on_event("startup")
def startup_event() -> None:
    load_artifacts()


def _extract_shap_for_class(
    shap_raw: Any, class_idx: int, n_features: int
) -> np.ndarray:
    """Normalize SHAP output across shap library versions (list vs 3D ndarray)."""
    if isinstance(shap_raw, list):
        arr = np.asarray(shap_raw[class_idx], dtype=float)
        return arr[0] if arr.ndim == 2 else arr.reshape(-1)[:n_features]

    arr = np.asarray(shap_raw, dtype=float)
    if arr.ndim == 3:
        # Shape: (n_samples, n_features, n_classes)
        return arr[0, :, class_idx]
    if arr.ndim == 2:
        if arr.shape[1] == n_features:
            return arr[0]
        return arr[:, class_idx]
    return arr.reshape(-1)[:n_features]


@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "model_loaded": model_artifact is not None,
    }


@app.get("/model-info")
def get_model_info() -> Dict[str, Any]:
    if model_artifact is None:
        load_artifacts()
    return {
        "model_type": model_metrics.get("model_type", "RandomForestClassifier"),
        "accuracy": model_metrics.get("accuracy"),
        "dataset_rows": model_metrics.get("dataset_rows"),
        "classes": model_artifact["classes"],
        "features": model_artifact["features"],
        "protected_attributes_excluded": model_artifact.get(
            "protected_attributes_excluded", ["gender", "age"]
        ),
        "feature_importances": model_metrics.get("feature_importances", {}),
        "classification_report": model_metrics.get("classification_report", {}),
        "trained_at": model_metrics.get("trained_at"),
        "disclaimer": DISCLAIMER,
    }


@app.post("/predict")
def predict(req: PredictionRequest) -> Dict[str, Any]:
    if model_artifact is None or explainer is None:
        load_artifacts()

    features: List[str] = model_artifact["features"]
    model = model_artifact["model"]
    classes: List[str] = model_artifact["classes"]

    # Derive annual_income and ratios if not explicitly passed
    annual_income = (
        req.annual_income
        if req.annual_income is not None
        else float((req.monthly_income or 0.0) * 12.0)
    )
    monthly_income = (
        req.monthly_income
        if req.monthly_income is not None
        else (annual_income / 12.0 if annual_income > 0 else 0.0)
    )
    proposed_emi = req.requested_amount / max(req.requested_tenure_months, 1.0)
    total_emi = req.existing_emi + proposed_emi

    emi_to_income_ratio = (
        req.emi_to_income_ratio
        if req.emi_to_income_ratio is not None
        else (total_emi / monthly_income if monthly_income > 0 else 1.0)
    )
    loan_to_income_ratio = (
        req.loan_to_income_ratio
        if req.loan_to_income_ratio is not None
        else (req.requested_amount / annual_income if annual_income > 0 else 5.0)
    )
    disposable_after_emi = (
        req.disposable_after_emi
        if req.disposable_after_emi is not None
        else (monthly_income - (req.monthly_expenses or 0.0) - total_emi)
    )

    row = {
        "annual_income": float(annual_income),
        "employment_years": float(req.employment_years),
        "existing_emi": float(req.existing_emi),
        "emi_to_income_ratio": float(round(emi_to_income_ratio, 4)),
        "loan_to_income_ratio": float(round(loan_to_income_ratio, 4)),
        "disposable_after_emi": float(round(disposable_after_emi, 2)),
        "cibil_score": float(req.cibil_score),
        "past_defaults": float(req.past_defaults),
        "debt_to_income_ratio": float(req.debt_to_income_ratio),
        "credit_utilization": float(req.credit_utilization),
        "avg_6m_balance": float(req.avg_6m_balance),
        "savings_rate_6m": float(req.savings_rate_6m),
        "bounced_cheques_6m": float(req.bounced_cheques_6m),
        "requested_amount": float(req.requested_amount),
        "requested_tenure_months": float(req.requested_tenure_months),
    }

    X_df = pd.DataFrame([row], columns=features)

    try:
        probs = model.predict_proba(X_df)[0]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction error: {exc}")

    pred_idx = int(np.argmax(probs))
    predicted_risk = classes[pred_idx]
    confidence = round(float(probs[pred_idx]), 4)

    probabilities = {
        cls: round(float(prob), 4) for cls, prob in zip(classes, probs)
    }

    shap_raw = explainer.shap_values(X_df)
    shap_vec = _extract_shap_for_class(shap_raw, pred_idx, len(features))

    # Also compute High-risk class SHAP values for consistent risk directionality
    high_idx = classes.index("High") if "High" in classes else pred_idx
    high_risk_shap_vec = _extract_shap_for_class(shap_raw, high_idx, len(features))

    shap_values_dict: Dict[str, float] = {}
    top_factors: List[Dict[str, Any]] = []

    for i, feat in enumerate(features):
        val_shap = round(float(shap_vec[i]), 5)
        risk_shap = round(float(high_risk_shap_vec[i]), 5)
        shap_values_dict[feat] = val_shap

        if risk_shap > 0.005:
            direction = "Increases Risk"
        elif risk_shap < -0.005:
            direction = "Reduces Risk"
        else:
            direction = "Neutral"

        top_factors.append(
            {
                "feature": feat,
                "label": FEATURE_LABELS.get(feat, feat),
                "value": row[feat],
                "shap_value": val_shap,
                "risk_impact": risk_shap,
                "abs_impact": round(abs(val_shap), 5),
                "direction": direction,
            }
        )

    top_factors.sort(key=lambda item: item["abs_impact"], reverse=True)

    return {
        "risk_level": predicted_risk,
        "confidence": confidence,
        "probabilities": probabilities,
        "shap_values": shap_values_dict,
        "top_factors": top_factors,
        "features_used": row,
        "protected_attributes_excluded": ["gender", "age"],
        "disclaimer": DISCLAIMER,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
