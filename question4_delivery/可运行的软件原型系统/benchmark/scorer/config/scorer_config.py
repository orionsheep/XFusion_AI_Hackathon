from __future__ import annotations

"""Top-level scorer configuration loading."""

from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from scorer.config.metric_registry import (
    DEFAULT_LLM_JUDGE_REGISTRY,
    LEADERBOARD_WEIGHTS,
)

DEFAULT_METRIC_WEIGHTS: dict[str, dict[str, float]] = {
    "Accurate_Retrieval": {
        "exact_match": 0.35,
        "f1": 0.25,
        "substring_exact_match": 0.10,
        "element_recall": 0.20,
        "llm_judge_qa": 0.45,
    },
    "Conflict_Resolution": {
        "exact_match": 0.25,
        "f1": 0.25,
        "substring_exact_match": 0.10,
        "llm_judge_qa": 0.50,
    },
    "Long_Range_Understanding": {
        "f1": 0.15,
        "substring_exact_match": 0.10,
        "summary_fact_f1": 0.25,
        "rougeL_recall": 0.05,
        "llm_judge_qa": 0.75,
        "llm_judge_summary": 0.80,
    },
    "Test_Time_Learning": {
        "exact_match": 0.55,
        "f1": 0.45,
        "recall@3": 0.70,
        "recall@5": 0.20,
        "recall@10": 0.10,
    },
}

DEFAULT_METRIC_GROUP_WEIGHTS: dict[str, dict[str, float]] = {
    "ar_factoid_short": {
        "exact_match": 0.50,
        "f1": 0.35,
        "substring_exact_match": 0.15,
    },
    "ar_factoid_open": {
        "llm_judge_qa": 0.75,
        "f1": 0.15,
        "substring_exact_match": 0.10,
    },
    "ar_event_sequence": {
        "element_recall": 0.50,
        "f1": 0.30,
        "substring_exact_match": 0.20,
    },
    "ar_span_set": {
        "element_recall": 1.00,
    },
    "cr_final_value": {
        "exact_match": 0.35,
        "f1": 0.40,
        "substring_exact_match": 0.25,
    },
    "cr_resolution_open": {
        "llm_judge_qa": 0.75,
        "f1": 0.15,
        "substring_exact_match": 0.10,
    },
    "lru_summary_open": {
        "llm_judge_summary": 0.80,
        "summary_fact_f1": 0.15,
        "rougeL_recall": 0.05,
    },
    "lru_fact_open": {
        "llm_judge_qa": 0.75,
        "f1": 0.15,
        "substring_exact_match": 0.10,
    },
    "ttl_icl_classification": {
        "exact_match": 0.60,
        "f1": 0.40,
    },
    "ttl_recsys_rank": {
        "recall@3": 0.70,
        "recall@5": 0.20,
        "recall@10": 0.10,
    },
}

_MISSING = object()


@dataclass(slots=True)
class ScorerConfig:
    """Runtime scorer options that affect report aggregation."""

    task_weights: dict[str, float]
    metric_weights: dict[str, dict[str, float]]
    metric_group_weights: dict[str, dict[str, float]]
    judge_metric_registry: dict[tuple[str, str], list[str]]


def _ensure_mapping(value: Any, field_name: str) -> dict[str, Any]:
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise ValueError(f"Scorer config field `{field_name}` must be a mapping object.")
    return value


def _coerce_task_weights(raw_weights: dict[str, Any]) -> dict[str, float]:
    weights = dict(LEADERBOARD_WEIGHTS)
    for task_type, value in raw_weights.items():
        try:
            weight = float(value)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"Task weight for `{task_type}` must be numeric.") from exc
        if weight < 0:
            raise ValueError(f"Task weight for `{task_type}` must be non-negative.")
        weights[str(task_type)] = weight
    return weights


def _coerce_metric_weights(raw_weights: dict[str, Any]) -> dict[str, dict[str, float]]:
    weights = {
        task_type: dict(metric_weights)
        for task_type, metric_weights in DEFAULT_METRIC_WEIGHTS.items()
    }
    for task_type, raw_metric_weights in raw_weights.items():
        metric_mapping = _ensure_mapping(raw_metric_weights, f"metric_weights.{task_type}")
        task_metric_weights = dict(weights.get(str(task_type), {}))
        for metric_name, value in metric_mapping.items():
            try:
                weight = float(value)
            except (TypeError, ValueError) as exc:
                raise ValueError(
                    f"Metric weight for `{task_type}.{metric_name}` must be numeric."
                ) from exc
            if weight < 0:
                raise ValueError(
                    f"Metric weight for `{task_type}.{metric_name}` must be non-negative."
                )
            task_metric_weights[str(metric_name)] = weight
        weights[str(task_type)] = task_metric_weights
    return weights


def _coerce_metric_group_weights(raw_weights: dict[str, Any]) -> dict[str, dict[str, float]]:
    weights = {
        metric_group: dict(metric_weights)
        for metric_group, metric_weights in DEFAULT_METRIC_GROUP_WEIGHTS.items()
    }
    for metric_group, raw_metric_weights in raw_weights.items():
        metric_mapping = _ensure_mapping(raw_metric_weights, f"metric_group_weights.{metric_group}")
        group_metric_weights = dict(weights.get(str(metric_group), {}))
        for metric_name, value in metric_mapping.items():
            try:
                weight = float(value)
            except (TypeError, ValueError) as exc:
                raise ValueError(
                    f"Metric-group weight for `{metric_group}.{metric_name}` must be numeric."
                ) from exc
            if weight < 0:
                raise ValueError(
                    f"Metric-group weight for `{metric_group}.{metric_name}` must be non-negative."
                )
            group_metric_weights[str(metric_name)] = weight
        weights[str(metric_group)] = group_metric_weights
    return weights


def _coerce_string_list(value: Any, field_name: str) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str) or not isinstance(value, Sequence):
        raise ValueError(f"Scorer config field `{field_name}` must be a list of strings.")
    values = [str(item) for item in value]
    invalid = [item for item in values if not item]
    if invalid:
        raise ValueError(f"Scorer config field `{field_name}` contains an empty string.")
    return values


def _default_judge_metric_registry() -> dict[tuple[str, str], list[str]]:
    return {
        (task_type, sub_dataset): list(metric_names)
        for (task_type, sub_dataset), metric_names in DEFAULT_LLM_JUDGE_REGISTRY.items()
    }


def _coerce_judge_metric_registry(raw_routes: Any) -> dict[tuple[str, str], list[str]]:
    if raw_routes is _MISSING:
        return _default_judge_metric_registry()

    routes: dict[tuple[str, str], list[str]] = {}
    route_mapping = _ensure_mapping(raw_routes, "scoring.judge_metrics")
    for metric_name, raw_task_routes in route_mapping.items():
        task_routes = _ensure_mapping(
            raw_task_routes,
            f"scoring.judge_metrics.{metric_name}",
        )
        for task_type, raw_sub_datasets in task_routes.items():
            sub_datasets = _coerce_string_list(
                raw_sub_datasets,
                f"scoring.judge_metrics.{metric_name}.{task_type}",
            )
            for sub_dataset in sub_datasets:
                route = (str(task_type), sub_dataset)
                route_metrics = routes.setdefault(route, [])
                if str(metric_name) not in route_metrics:
                    route_metrics.append(str(metric_name))
    return routes


def load_scorer_config(config_path: Path | None = None) -> ScorerConfig:
    if config_path is None:
        return ScorerConfig(
            task_weights=dict(LEADERBOARD_WEIGHTS),
            metric_weights={
                task_type: dict(metric_weights)
                for task_type, metric_weights in DEFAULT_METRIC_WEIGHTS.items()
            },
            metric_group_weights={
                metric_group: dict(metric_weights)
                for metric_group, metric_weights in DEFAULT_METRIC_GROUP_WEIGHTS.items()
            },
            judge_metric_registry=_default_judge_metric_registry(),
        )

    try:
        import yaml
    except ImportError as exc:
        raise RuntimeError(
            "Reading scorer YAML config requires PyYAML. Install with `pip install pyyaml`."
        ) from exc

    with config_path.open("r", encoding="utf-8") as file:
        data = yaml.safe_load(file) or {}

    if not isinstance(data, dict):
        raise ValueError("Scorer config must be a mapping object.")

    scoring = _ensure_mapping(data.get("scoring"), "scoring")
    raw_weights = _ensure_mapping(
        scoring.get("task_weights", data.get("task_weights")),
        "scoring.task_weights",
    )
    raw_metric_weights = _ensure_mapping(
        scoring.get("metric_weights", data.get("metric_weights")),
        "scoring.metric_weights",
    )
    raw_metric_group_weights = _ensure_mapping(
        scoring.get("metric_group_weights", data.get("metric_group_weights")),
        "scoring.metric_group_weights",
    )
    raw_judge_metrics = scoring.get("judge_metrics", data.get("judge_metrics", _MISSING))
    return ScorerConfig(
        task_weights=_coerce_task_weights(raw_weights),
        metric_weights=_coerce_metric_weights(raw_metric_weights),
        metric_group_weights=_coerce_metric_group_weights(raw_metric_group_weights),
        judge_metric_registry=_coerce_judge_metric_registry(raw_judge_metrics),
    )
