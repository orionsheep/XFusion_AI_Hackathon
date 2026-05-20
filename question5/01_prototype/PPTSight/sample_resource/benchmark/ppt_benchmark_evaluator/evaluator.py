from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from statistics import mean
from typing import Any, Callable

from .metrics import (
    choice_score,
    evidence_score,
    latency_score,
    no_answer_score,
    open_answer_score,
    short_answer_score,
    true_false_score,
)
from .llm_judge import LLMJudge


OBJECTIVE_WEIGHTS = {
    "management": 10.0,
    "retrieval": 15.0,
    "qa": 25.0,
    "performance": 10.0,
    "stability": 10.0,
}


def evaluate(
    public: dict[str, Any],
    gold: dict[str, Any],
    submission: dict[str, Any],
    judge_config: dict[str, Any] | None = None,
    progress_callback: Callable[[int, int, dict[str, Any]], None] | None = None,
    concurrency: int = 1,
) -> dict[str, Any]:
    all_gold_items = _gold_items(gold)
    invalid_gold_count = len([item for item in all_gold_items if not _has_answer_value(item.get("correctAnswer"))])
    gold_items = [item for item in all_gold_items if _has_answer_value(item.get("correctAnswer"))]
    task_by_id = {str(item.get("id")): item for item in public.get("tasks", [])}
    answers_by_id = _answers_by_id(submission)
    llm_judge = LLMJudge(judge_config or {})

    def score_gold_item(index: int, gold_item: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        item_id = str(gold_item.get("id"))
        task = task_by_id.get(item_id, gold_item)
        pred_item = answers_by_id.get(item_id, {})

        question_type = gold_item.get("questionType") or task.get("questionType")
        pred_answer = pred_item.get("answer")
        answer_detail = _score_answer(question_type, pred_answer, gold_item, task, llm_judge)
        ev_detail = evidence_score(pred_item.get("evidence", []) or [], gold_item.get("goldEvidence", []) or [])
        evidence_evaluated = bool(ev_detail.get("evidenceEvaluated", 1.0))
        qa_score = (
            0.8 * answer_detail["answerScore"] + 0.2 * ev_detail["evidenceScore"]
            if evidence_evaluated
            else answer_detail["answerScore"]
        )
        latency_ms = _safe_float(pred_item.get("latencyMs"))
        status_success = (
            1.0
            if pred_item.get("status", "success") == "success" and _has_answer_value(pred_answer)
            else 0.0
        )
        perf_score = latency_score(latency_ms, gold_item.get("latencyTarget")) if status_success else 0.0
        quality_success = status_success * answer_detail["answerScore"]

        return index, {
            "id": task.get("id"),
            "questionType": question_type,
            "answerScore": round(answer_detail["answerScore"], 6),
            "evidenceScore": round(ev_detail["evidenceScore"], 6),
            "qaScore": round(qa_score, 6),
            "latencyMs": latency_ms,
            "latencyScore": round(perf_score * answer_detail["answerScore"], 6),
            "statusSuccess": status_success,
            "qualitySuccess": quality_success,
            "answerDetail": _rounded_dict(answer_detail),
            "evidenceDetail": _rounded_dict(ev_detail),
            "_evidenceEvaluated": evidence_evaluated,
        }

    total_items = len(gold_items)
    concurrency = max(1, int(concurrency or 1))
    indexed_results: list[tuple[int, dict[str, Any]]] = []
    if concurrency == 1 or total_items <= 1:
        for index, gold_item in enumerate(gold_items, start=1):
            result = score_gold_item(index, gold_item)
            indexed_results.append(result)
            if progress_callback:
                progress_callback(len(indexed_results), total_items, result[1])
    else:
        with ThreadPoolExecutor(max_workers=concurrency) as executor:
            futures = [
                executor.submit(score_gold_item, index, gold_item)
                for index, gold_item in enumerate(gold_items, start=1)
            ]
            for future in as_completed(futures):
                result = future.result()
                indexed_results.append(result)
                if progress_callback:
                    progress_callback(len(indexed_results), total_items, result[1])

    item_results = [item for _, item in sorted(indexed_results, key=lambda value: value[0])]
    answer_scores = [item["answerScore"] for item in item_results]
    evidence_scores = [item["evidenceScore"] for item in item_results if item.pop("_evidenceEvaluated")]
    doc_hits = [item["evidenceDetail"]["docHit"] for item in item_results if item["evidenceDetail"].get("evidenceEvaluated")]
    page_hits = [item["evidenceDetail"]["pageHit"] for item in item_results if item["evidenceDetail"].get("evidenceEvaluated")]
    mrrs = [item["evidenceDetail"]["mrr"] for item in item_results if item["evidenceDetail"].get("evidenceEvaluated")]
    ndcgs = [item["evidenceDetail"]["ndcg"] for item in item_results if item["evidenceDetail"].get("evidenceEvaluated")]
    latency_scores = [item["latencyScore"] for item in item_results]
    latency_values = [item["latencyMs"] for item in item_results if item["latencyMs"] is not None]
    success_values = [item["statusSuccess"] for item in item_results]
    quality_success_values = [item["qualitySuccess"] for item in item_results]

    qa_raw = _safe_mean([item["qaScore"] for item in item_results])
    retrieval_raw = 0.3 * _safe_mean(doc_hits) + 0.3 * _safe_mean(page_hits) + 0.2 * _safe_mean(mrrs) + 0.2 * _safe_mean(ndcgs)
    performance_raw = _safe_mean(latency_scores)
    stability_raw = _stability_score(quality_success_values, answers_by_id)
    management_raw = _management_score(gold_items, answers_by_id, quality_success_values)

    module_scores = {
        "management": OBJECTIVE_WEIGHTS["management"] * management_raw,
        "retrieval": OBJECTIVE_WEIGHTS["retrieval"] * retrieval_raw,
        "qa": OBJECTIVE_WEIGHTS["qa"] * qa_raw,
        "performance": OBJECTIVE_WEIGHTS["performance"] * performance_raw,
        "stability": OBJECTIVE_WEIGHTS["stability"] * stability_raw,
    }
    objective = sum(module_scores.values())
    max_objective = sum(OBJECTIVE_WEIGHTS.values())
    scoring_notes = []
    if not doc_hits:
        max_objective -= OBJECTIVE_WEIGHTS["retrieval"]
        scoring_notes.append("答案集未提供 goldEvidence，检索模块不计入有效满分。")
    if invalid_gold_count:
        scoring_notes.append(f"答案集中有 {invalid_gold_count} 道题缺少 correctAnswer，已从评分中跳过。")

    return {
        "teamId": submission.get("teamId"),
        "runId": submission.get("runId"),
        "corpusId": submission.get("corpusId") or public.get("corpusId"),
        "objectiveScore": round(objective, 4),
        "maxObjectiveScore": round(max_objective, 4),
        "normalizedScore": round(100 * objective / max_objective, 4) if max_objective else 0.0,
        "scoringNotes": scoring_notes,
        "moduleScores": {key: round(value, 4) for key, value in module_scores.items()},
        "rawScores": {
            "management": round(management_raw, 6),
            "retrieval": round(retrieval_raw, 6),
            "qa": round(qa_raw, 6),
            "performance": round(performance_raw, 6),
            "stability": round(stability_raw, 6),
        },
        "metrics": {
            "answerMean": round(_safe_mean(answer_scores), 6),
            "evidenceMean": round(_safe_mean(evidence_scores), 6),
            "docRecallAt3": round(_safe_mean(doc_hits), 6),
            "pageAccAt3": round(_safe_mean(page_hits), 6),
            "mrr": round(_safe_mean(mrrs), 6),
            "ndcgAt3": round(_safe_mean(ndcgs), 6),
            "averageLatencyMs": round(_safe_mean(latency_values), 3),
            "latencyCount": len(latency_values),
            "latencyScoreMean": round(performance_raw, 6),
            "successRate": round(_safe_mean(success_values), 6),
        },
        "items": item_results,
    }


def _score_answer(
    question_type: str,
    prediction: Any,
    gold_item: dict[str, Any],
    task: dict[str, Any],
    llm_judge: LLMJudge,
) -> dict[str, float | str]:
    if question_type == "single_choice":
        return choice_score(prediction, gold_item.get("correctAnswer"), multiple=False)
    if question_type == "multiple_choice":
        return choice_score(prediction, gold_item.get("correctAnswer"), multiple=True)
    if question_type == "true_false":
        return true_false_score(prediction, gold_item.get("correctAnswer"))
    if question_type == "short_answer":
        return short_answer_score(prediction, gold_item)
    if question_type == "open_ended":
        return llm_judge.score_open_answer(task, prediction, gold_item)
    if question_type == "no_answer":
        return no_answer_score(prediction, gold_item)
    if question_type == "retrieval":
        return {"answerScore": 1.0}
    return short_answer_score(prediction, gold_item)


def _answers_by_id(submission: dict[str, Any]) -> dict[str, dict[str, Any]]:
    if isinstance(submission.get("answers"), list):
        return {str(item.get("id")): item for item in submission.get("answers", [])}

    tasks = submission.get("tasks")
    if not isinstance(tasks, list):
        return {}

    answers = {}
    for task in tasks:
        item = dict(task)
        if "answer" not in item and "modelAnswer" in item:
            item["answer"] = item.get("modelAnswer")
        answers[str(item.get("id"))] = item
    return answers


def _gold_items(gold: dict[str, Any]) -> list[dict[str, Any]]:
    if isinstance(gold.get("answers"), list):
        return gold.get("answers", [])
    return []


def _stability_score(success_values: list[float], answers_by_id: dict[str, dict[str, Any]]) -> float:
    success_rate = _safe_mean(success_values)
    explicit_consistency = [
        float(item["consistencyScore"])
        for item in answers_by_id.values()
        if item.get("consistencyScore") is not None
    ]
    consistency = _safe_mean(explicit_consistency) if explicit_consistency else success_rate
    no_crash = 1.0 if success_rate >= 0.999 else success_rate
    return 0.5 * success_rate + 0.3 * consistency + 0.2 * no_crash


def _management_score(
    gold_items: list[dict[str, Any]],
    answers_by_id: dict[str, dict[str, Any]],
    quality_success_values: list[float],
) -> float:
    if not gold_items:
        return 0.0
    answered = 0
    schema_valid = 0
    for gold_item in gold_items:
        item = answers_by_id.get(str(gold_item.get("id")), {})
        if not item:
            continue
        answer = item.get("answer")
        if _has_answer_value(answer):
            answered += 1
            if "status" in item and "latencyMs" in item and "evidence" in item:
                schema_valid += 1
    answer_coverage = answered / len(gold_items)
    schema_score = schema_valid / len(gold_items)
    quality_rate = _safe_mean(quality_success_values)
    return 0.2 * answer_coverage + 0.3 * schema_score + 0.5 * quality_rate


def _safe_mean(values: list[float]) -> float:
    return mean(values) if values else 0.0


def _safe_float(value: Any) -> float | None:
    try:
        if value is None or value == "":
            return None
        return float(value)
    except (TypeError, ValueError):
        return None


def _has_answer_value(value: Any) -> bool:
    if value is None or value == "":
        return False
    if isinstance(value, list):
        return len(value) > 0
    return True


def _rounded_dict(values: dict[str, Any]) -> dict[str, Any]:
    rounded = {}
    for key, value in values.items():
        if isinstance(value, float):
            rounded[key] = round(value, 6)
        else:
            rounded[key] = value
    return rounded
