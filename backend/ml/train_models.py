"""
ML Training & Model Comparison Pipeline for Water Demand Prediction.

Trains Linear Regression, Random Forest, and XGBoost models on identical
chronological train/test splits (strictly fitting preprocessing pipelines on
training data only), evaluates using MAE, RMSE, and R2, selects the best
performing model, and saves artifacts for FastAPI inference.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer, TransformedTargetRegressor
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, root_mean_squared_error, r2_score
from sklearn.model_selection import TimeSeriesSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

try:
    from xgboost import XGBRegressor
except ImportError:  # Lightweight fallback when xgboost binary is omitted in slim builds
    XGBRegressor = None

from ml.data_collector import PROCESSED_DIR, collect_demand_data
from ml.preprocessor import (
    FEATURE_COLUMNS_CATEGORICAL,
    FEATURE_COLUMNS_NUMERIC,
    TARGET_COLUMN,
    prepare_ml_dataset,
)

logger = logging.getLogger("uvicorn")

ML_DIR = Path(__file__).resolve().parent
ARTIFACTS_DIR = ML_DIR / "artifacts"
BEST_MODEL_PATH = ARTIFACTS_DIR / "best_demand_model.joblib"
METADATA_PATH = ARTIFACTS_DIR / "model_metadata.json"
TEST_PREDICTIONS_PATH = ARTIFACTS_DIR / "test_predictions.csv"
CLEANED_DAILY_PATH = PROCESSED_DIR / "cleaned_daily_demand.csv"


def _build_preprocessor() -> ColumnTransformer:
    numeric_pipeline = Pipeline(steps=[
        ("imputer", SimpleImputer(strategy="median")),
        ("scaler", StandardScaler()),
    ])
    categorical_pipeline = Pipeline(steps=[
        ("imputer", SimpleImputer(strategy="most_frequent")),
        ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
    ])
    return ColumnTransformer(
        transformers=[
            ("num", numeric_pipeline, FEATURE_COLUMNS_NUMERIC),
            ("cat", categorical_pipeline, FEATURE_COLUMNS_CATEGORICAL),
        ],
        remainder="drop",
    )


def _regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, float]:
    y_pred_clipped = np.maximum(0.0, y_pred)
    mae = float(mean_absolute_error(y_true, y_pred_clipped))
    rmse = float(root_mean_squared_error(y_true, y_pred_clipped))
    r2 = float(r2_score(y_true, y_pred_clipped))
    return {
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "r2": round(r2, 4),
    }


def _extract_feature_importance(pipeline: Pipeline, model_key: str) -> List[Dict[str, Any]]:
    pre = pipeline.named_steps["preprocessor"]
    reg = pipeline.named_steps["regressor"]
    if hasattr(reg, "regressor_"):
        reg = reg.regressor_
    feature_names = list(pre.get_feature_names_out())

    if hasattr(reg, "feature_importances_"):
        importances = reg.feature_importances_
    elif hasattr(reg, "coef_"):
        coefs = np.abs(reg.coef_)
        total = float(coefs.sum()) or 1.0
        importances = coefs / total
    else:
        return []

    pairs = sorted(
        zip(feature_names, importances),
        key=lambda x: float(x[1]),
        reverse=True,
    )[:12]
    return [
        {
            "feature": name.replace("num__", "").replace("cat__", ""),
            "importance": round(float(val), 4),
        }
        for name, val in pairs
    ]


def train_and_evaluate(
    force_refresh_data: bool = False,
    prefer_external: bool = True,
) -> Dict[str, Any]:
    """
    Execute end-to-end data collection, cleaning, chronological splitting,
    training of Linear Regression / Random Forest / XGBoost, comparison on
    MAE / RMSE / R2, and artifact persistence.
    """
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

    raw_df, source_meta = collect_demand_data(
        force_refresh=force_refresh_data,
        lookback_days=365,
        prefer_external=prefer_external,
    )
    dataset = prepare_ml_dataset(raw_df, source_meta, train_ratio=0.80)

    # Save cleaned historical daily demand series
    dataset.daily_clean.to_csv(CLEANED_DAILY_PATH, index=False)

    feature_cols = FEATURE_COLUMNS_NUMERIC + FEATURE_COLUMNS_CATEGORICAL
    X_train = dataset.train_df[feature_cols]
    y_train = dataset.train_df[TARGET_COLUMN].values
    X_test = dataset.test_df[feature_cols]
    y_test = dataset.test_df[TARGET_COLUMN].values

    # Naive 7-day rolling mean baseline for comparison
    baseline_test_pred = dataset.test_df["rolling_mean_7"].values
    baseline_metrics = _regression_metrics(y_test, baseline_test_pred)

    candidates = {
        "Linear Regression": {
            "key": "linear_regression",
            "estimator": lambda: LinearRegression(),
        },
        "Random Forest": {
            "key": "random_forest",
            "estimator": lambda: TransformedTargetRegressor(
                regressor=RandomForestRegressor(
                    n_estimators=300,
                    max_depth=16,
                    min_samples_leaf=3,
                    random_state=42,
                    n_jobs=-1,
                ),
                func=np.log1p,
                inverse_func=np.expm1,
            ),
        },
        "XGBoost": {
            "key": "xgboost",
            "estimator": lambda: TransformedTargetRegressor(
                regressor=(
                    XGBRegressor(
                        n_estimators=350,
                        learning_rate=0.05,
                        max_depth=5,
                        subsample=0.85,
                        colsample_bytree=0.85,
                        reg_alpha=1.0,
                        reg_lambda=2.0,
                        objective="reg:squarederror",
                        random_state=42,
                        n_jobs=-1,
                    )
                    if XGBRegressor is not None
                    else HistGradientBoostingRegressor(
                        max_iter=350,
                        learning_rate=0.05,
                        max_depth=5,
                        l2_regularization=2.0,
                        random_state=42,
                    )
                ),
                func=np.log1p,
                inverse_func=np.expm1,
            ),
        },
    }

    comparison: List[Dict[str, Any]] = []
    trained_pipelines: Dict[str, Pipeline] = {}
    test_preds_frame = dataset.test_df[["date", "zone", TARGET_COLUMN]].copy()
    test_preds_frame["date"] = test_preds_frame["date"].dt.strftime("%Y-%m-%d")

    tscv = TimeSeriesSplit(n_splits=min(5, max(2, len(X_train) // 100)))

    for display_name, cfg in candidates.items():
        pipe = Pipeline(steps=[
            ("preprocessor", _build_preprocessor()),
            ("regressor", cfg["estimator"]()),
        ])

        # Chronological CV on training set only
        cv_rmses: List[float] = []
        cv_maes: List[float] = []
        for tr_idx, val_idx in tscv.split(X_train):
            cv_pipe = Pipeline(steps=[
                ("preprocessor", _build_preprocessor()),
                ("regressor", cfg["estimator"]()),
            ])
            cv_pipe.fit(X_train.iloc[tr_idx], y_train[tr_idx])
            val_pred = np.maximum(0.0, cv_pipe.predict(X_train.iloc[val_idx]))
            cv_rmses.append(float(root_mean_squared_error(y_train[val_idx], val_pred)))
            cv_maes.append(float(mean_absolute_error(y_train[val_idx], val_pred)))

        # Fit final candidate on full training split and evaluate on held-out test split
        pipe.fit(X_train, y_train)
        train_pred = np.maximum(0.0, pipe.predict(X_train))
        test_pred = np.maximum(0.0, pipe.predict(X_test))

        train_metrics = _regression_metrics(y_train, train_pred)
        test_metrics = _regression_metrics(y_test, test_pred)

        trained_pipelines[display_name] = pipe
        test_preds_frame[f"pred_{cfg['key']}"] = np.round(test_pred, 2)

        comparison.append({
            "model_name": display_name,
            "model_key": cfg["key"],
            "mae": test_metrics["mae"],
            "rmse": test_metrics["rmse"],
            "r2": test_metrics["r2"],
            "train_mae": train_metrics["mae"],
            "train_rmse": train_metrics["rmse"],
            "train_r2": train_metrics["r2"],
            "cv_mae_mean": round(float(np.mean(cv_maes)), 2),
            "cv_rmse_mean": round(float(np.mean(cv_rmses)), 2),
            "selected": False,
        })

    # Select best model based on lowest held-out test RMSE, then MAE, then highest R2
    comparison.sort(key=lambda m: (m["rmse"], m["mae"], -m["r2"]))
    best_entry = comparison[0]
    best_entry["selected"] = True
    best_name = best_entry["model_name"]
    best_key = best_entry["model_key"]
    best_pipeline = trained_pipelines[best_name]

    test_preds_frame["pred_best"] = test_preds_frame[f"pred_{best_key}"]
    test_preds_frame.to_csv(TEST_PREDICTIONS_PATH, index=False)

    # Per-zone error metrics for slice-based evaluation
    zone_metrics: List[Dict[str, Any]] = []
    for zone, zdf in test_preds_frame.groupby("zone"):
        zm = _regression_metrics(zdf[TARGET_COLUMN].values, zdf["pred_best"].values)
        zone_metrics.append({
            "zone": zone,
            "test_days": int(len(zdf)),
            "mean_actual_L": round(float(zdf[TARGET_COLUMN].mean()), 2),
            "mae": zm["mae"],
            "rmse": zm["rmse"],
            "r2": zm["r2"],
        })

    # Persist winning pipeline
    model_version = datetime.now(timezone.utc).strftime("%Y.%m.%d")
    joblib.dump(
        {
            "pipeline": best_pipeline,
            "model_name": best_name,
            "model_key": best_key,
            "model_version": model_version,
            "feature_columns": feature_cols,
        },
        BEST_MODEL_PATH,
        compress=3,
    )

    metadata = {
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "model_version": model_version,
        "selected_model": best_name,
        "selected_model_key": best_key,
        "selection_criterion": "Lowest held-out chronological test RMSE",
        "baseline_7d_rolling_mean": baseline_metrics,
        "model_comparison": comparison,
        "feature_importance": _extract_feature_importance(best_pipeline, best_key),
        "zone_test_metrics": zone_metrics,
        "split_date": dataset.split_date,
        "data_source": source_meta,
        "cleaning_report": dataset.cleaning_report,
    }
    METADATA_PATH.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    logger.info(
        "[ML Train] Complete. Best model=%s (MAE=%.2f, RMSE=%.2f, R2=%.4f)",
        best_name,
        best_entry["mae"],
        best_entry["rmse"],
        best_entry["r2"],
    )
    return metadata


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    result = train_and_evaluate(force_refresh_data=False, prefer_external=True)
    print(json.dumps(result["model_comparison"], indent=2))
    print("Selected:", result["selected_model"])
