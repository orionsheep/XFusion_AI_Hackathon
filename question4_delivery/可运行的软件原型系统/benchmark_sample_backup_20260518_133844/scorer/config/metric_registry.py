from __future__ import annotations

"""Central registry for task -> metric routing."""

from collections.abc import Mapping, Sequence

# Rule metrics remain the scoring backbone. `metric_group` should describe the
# evaluation strategy of a question rather than the raw source dataset name.
METRIC_REGISTRY: dict[tuple[str, str], list[str]] = {
    ("Accurate_Retrieval", "ar_factoid_short"): ["exact_match", "f1", "substring_exact_match"],
    ("Accurate_Retrieval", "ar_factoid_open"): ["exact_match", "f1", "substring_exact_match"],
    ("Accurate_Retrieval", "ar_event_sequence"): ["exact_match", "f1", "substring_exact_match", "element_recall"],
    ("Accurate_Retrieval", "ar_span_set"): ["element_recall"],
    ("Accurate_Retrieval", "default"): ["exact_match", "f1", "substring_exact_match"],
    ("Conflict_Resolution", "cr_final_value"): ["exact_match", "f1", "substring_exact_match"],
    ("Conflict_Resolution", "cr_resolution_open"): ["exact_match", "f1", "substring_exact_match"],
    ("Conflict_Resolution", "default"): ["exact_match", "f1", "substring_exact_match"],
    ("Long_Range_Understanding", "lru_summary_open"): ["rougeL_recall", "summary_fact_f1"],
    ("Long_Range_Understanding", "lru_fact_open"): ["f1", "substring_exact_match"],
    ("Long_Range_Understanding", "default"): ["rougeL_recall", "summary_fact_f1"],
    ("Test_Time_Learning", "ttl_icl_classification"): ["exact_match", "f1"],
    ("Test_Time_Learning", "ttl_recsys_rank"): ["recall@3", "recall@5", "recall@10"],
    ("Test_Time_Learning", "default"): ["exact_match", "f1"],
}

LEADERBOARD_WEIGHTS: dict[str, float] = {
    "Accurate_Retrieval": 0.30,
    "Conflict_Resolution": 0.25,
    "Long_Range_Understanding": 0.25,
    "Test_Time_Learning": 0.20,
}

DEFAULT_LLM_JUDGE_REGISTRY: dict[tuple[str, str], list[str]] = {
    # Only open-ended retrieval questions with substantial wording variance
    # should pay the cost of semantic QA judging.
    ("Accurate_Retrieval", "ar_factoid_open"): ["llm_judge_qa"],
    # Conflict tasks only need QA Judge when the expected output is a resolved
    # conclusion sentence rather than a short final value.
    ("Conflict_Resolution", "cr_resolution_open"): ["llm_judge_qa"],
    # Long-range summary / synthesis questions benefit most from semantic
    # judging because rule metrics alone under-reward valid paraphrases.
    ("Long_Range_Understanding", "lru_summary_open"): ["llm_judge_summary"],
    ("Long_Range_Understanding", "lru_fact_open"): ["llm_judge_qa"],
}

# Backward-compatible alias for callers/tests that import the old name.
LLM_JUDGE_REGISTRY = DEFAULT_LLM_JUDGE_REGISTRY

# Different raw sub-dataset names can share the same scoring recipe.
_SUB_DATASET_ALIASES: dict[str, str] = {
    # Preferred metric groups for the current public scorer package.
    "ar_factoid_short": "ar_factoid_short",
    "ar_factoid_open": "ar_factoid_open",
    "ar_event_sequence": "ar_event_sequence",
    "ar_span_set": "ar_span_set",
    "cr_final_value": "cr_final_value",
    "cr_resolution_open": "cr_resolution_open",
    "lru_summary_open": "lru_summary_open",
    "lru_fact_open": "lru_fact_open",
    "ttl_icl_classification": "ttl_icl_classification",
    "ttl_recsys_rank": "ttl_recsys_rank",
    # Legacy source-dataset names remain accepted so older data packages still
    # resolve to sensible scoring behavior.
    "longmemeval_s": "ar_factoid_short",
    "longmemeval_m": "ar_factoid_short",
    "longmemeval": "ar_factoid_short",
    "ruler": "ar_span_set",
    "eventqa": "ar_event_sequence",
    "conflict_resolution": "cr_final_value",
    "infbench_sum": "lru_summary_open",
    "detective_qa": "lru_fact_open",
    "icl": "ttl_icl_classification",
    "recsys": "ttl_recsys_rank",
}


def normalize_sub_dataset(sub_dataset: str | None) -> str:
    if not sub_dataset:
        return "default"
    return _SUB_DATASET_ALIASES.get(sub_dataset, sub_dataset)


def resolve_metrics(
    task_type: str,
    sub_dataset: str | None,
    enable_judge: bool = False,
    judge_metric_registry: Mapping[tuple[str, str], Sequence[str]] | None = None,
) -> list[str]:
    raw_sub_dataset = str(sub_dataset) if sub_dataset else "default"
    normalized = normalize_sub_dataset(sub_dataset)
    metrics = list(
        METRIC_REGISTRY.get((task_type, normalized))
        or METRIC_REGISTRY.get((task_type, "default"), [])
    )
    if enable_judge:
        registry = DEFAULT_LLM_JUDGE_REGISTRY if judge_metric_registry is None else judge_metric_registry
        # Prefer explicit raw sub-dataset routes, then fall back to alias-based routes.
        if (task_type, raw_sub_dataset) in registry:
            metrics.extend(registry[(task_type, raw_sub_dataset)])
        elif (task_type, normalized) in registry:
            metrics.extend(registry[(task_type, normalized)])
        elif (task_type, "default") in registry:
            metrics.extend(registry[(task_type, "default")])
    return metrics
