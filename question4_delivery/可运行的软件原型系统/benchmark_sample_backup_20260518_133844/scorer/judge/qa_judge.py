from __future__ import annotations

"""QA-style LLM judge wrapper with prompt selection by question type."""

import json

from scorer.judge.client import JudgeClient
from scorer.judge.prompts import QA_PROMPTS, build_response_contract


def judge_qa_answer(
    question: str,
    ground_truth: list[str],
    prediction: str,
    question_type: str | None = None,
    client: JudgeClient | None = None,
    cache_context: dict[str, object] | None = None,
) -> int:
    if client is None:
        raise ValueError("Judge client is required for QA judging.")

    # Different question types can tolerate different kinds of wording variance,
    # so we route them to slightly different judging instructions.
    prompt_template = QA_PROMPTS.get(question_type or "", QA_PROMPTS["default"])
    prompt = prompt_template.format(
        question=question,
        ground_truth=" | ".join(ground_truth),
        prediction=prediction,
        question_type=question_type or "unknown",
    )
    prompt += build_response_contract(
        score_spec="0 或 1",
        include_reason=client.config.include_reason,
        reason_max_chars=client.config.reason_max_chars,
    )
    response = client.judge(prompt, cache_context=cache_context)
    payload = json.loads(response)
    score = int(payload.get("score", 0))
    # Keep the public metric binary for easier aggregation with rule metrics.
    return 1 if score > 0 else 0
