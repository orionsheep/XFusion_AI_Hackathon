from __future__ import annotations

"""Minimal schema validation for scorer input JSON files."""

from typing import Any


class SchemaValidationError(ValueError):
    """Raised when scorer input JSON has an invalid schema."""


def validate_ground_truth_schema(payload: dict[str, Any]) -> None:
    # Keep validation intentionally lightweight: enough to fail fast on broken
    # inputs without turning this module into a full schema framework.
    required_top_level = ["task_type", "qa_pairs"]
    for field in required_top_level:
        if field not in payload:
            raise SchemaValidationError(f"Missing ground truth field: {field}")
    if not isinstance(payload["qa_pairs"], list):
        raise SchemaValidationError("Field `qa_pairs` must be a list.")
    for index, item in enumerate(payload["qa_pairs"]):
        if not isinstance(item, dict):
            raise SchemaValidationError(f"qa_pairs[{index}] must be an object.")
        if "qa_pair_id" not in item:
            raise SchemaValidationError(f"qa_pairs[{index}] missing `qa_pair_id`.")
        if "answer" not in item:
            raise SchemaValidationError(f"qa_pairs[{index}] missing `answer`.")


def validate_submission_schema(payload: dict[str, Any]) -> None:
    required_top_level = ["results"]
    for field in required_top_level:
        if field not in payload:
            raise SchemaValidationError(f"Missing submission field: {field}")
    if not isinstance(payload["results"], list):
        raise SchemaValidationError("Field `results` must be a list.")
    for index, item in enumerate(payload["results"]):
        if not isinstance(item, dict):
            raise SchemaValidationError(f"results[{index}] must be an object.")
        if "answer" not in item:
            raise SchemaValidationError(f"results[{index}] missing `answer`.")
        has_qa_pair_id = isinstance(item.get("qa_pair_id"), str) and bool(item.get("qa_pair_id"))
        has_pair_indices = isinstance(item.get("context_index"), int) and isinstance(item.get("query_index"), int)
        # `qa_pair_id` is the preferred contract, while pair indices remain as a
        # compatibility fallback for older data or debugging fixtures.
        if not has_qa_pair_id and not has_pair_indices:
            raise SchemaValidationError(
                f"results[{index}] must contain `qa_pair_id` or both `context_index` and `query_index`."
            )
