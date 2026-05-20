from __future__ import annotations

"""Summary-style LLM judge wrapper that returns a normalized 0-1 score."""

import json

from scorer.judge.client import JudgeClient
from scorer.judge.prompts import SUMMARY_PROMPTS, build_response_contract


def judge_summary(
    prediction: str,
    references: list[str],
    client: JudgeClient | None = None,
    cache_context: dict[str, object] | None = None,
) -> dict[str, float]:
    if client is None:
        raise ValueError("Judge client is required for summary judging.")

    # Summary judging is intentionally single-template for now because the
    # current scorer only enables it on summary-like long-context tasks.
    prompt = SUMMARY_PROMPTS["default"].format(
        reference=" | ".join(references),
        prediction=prediction,
    )
    prompt += build_response_contract(
        score_spec="0 到 1 之间的小数",
        include_reason=client.config.include_reason,
        reason_max_chars=client.config.reason_max_chars,
    )
    response = client.judge(prompt, cache_context=cache_context)
    payload = json.loads(response)
    score = float(payload.get("score", 0.0))
    # Clamp model output so downstream aggregation never sees invalid ranges.
    score = max(0.0, min(1.0, score))
    return {"llm_judge_summary": score}
