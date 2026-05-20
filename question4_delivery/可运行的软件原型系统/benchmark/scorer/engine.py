from __future__ import annotations

"""Core scoring pipeline from alignment to report generation."""

from collections.abc import Iterable, Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

from scorer.config.judge_config import JudgeConfig
from scorer.config.judge_config import load_judge_config
from scorer.config.scorer_config import load_scorer_config
from scorer.config.metric_registry import resolve_metrics
from scorer.io.loader import load_ground_truth, load_submission
from scorer.io.writer import write_json, write_text
from scorer.leaderboard.aggregator import (
    aggregate_metrics,
    build_team_summary,
    compute_leaderboard,
    compute_query_score,
    generate_leaderboard_summary,
)
from scorer.metrics.base import ensure_text_list, metric_max_over_ground_truths, parse_output
from scorer.metrics.exact_match import exact_match_score, substring_exact_match_score
from scorer.metrics.factual_consistency import summary_fact_consistency_score
from scorer.metrics.f1 import f1_score
from scorer.metrics.recall import element_recall_score
from scorer.metrics.recsys import recall_at_k_from_prediction
from scorer.metrics.rouge import rouge_l_scores
from scorer.judge.client import JudgeClient
from scorer.judge.qa_judge import judge_qa_answer
from scorer.judge.summary_judge import judge_summary
from scorer.validation.schema import validate_ground_truth_schema, validate_submission_schema
from scorer.validation.submission import collect_submission_issues


def _build_lookup(items: Iterable[dict[str, Any]], key: str) -> dict[str, dict[str, Any]]:
    lookup: dict[str, dict[str, Any]] = {}
    for item in items:
        value = item.get(key)
        if isinstance(value, str) and value:
            lookup[value] = item
    return lookup


def _build_pair_lookup(items: Iterable[dict[str, Any]]) -> dict[tuple[int, int], dict[str, Any]]:
    lookup: dict[tuple[int, int], dict[str, Any]] = {}
    for item in items:
        context_index = item.get("context_index")
        query_index = item.get("query_index")
        if isinstance(context_index, int) and isinstance(query_index, int):
            lookup[(context_index, query_index)] = item
    return lookup


def _resolve_ground_truth_item(
    result: dict[str, Any],
    gt_by_id: dict[str, dict[str, Any]],
    gt_by_pair: dict[tuple[int, int], dict[str, Any]],
) -> tuple[dict[str, Any] | None, str | None]:
    # Prefer qa_pair_id because it is the canonical submission contract.
    qa_pair_id = result.get("qa_pair_id")
    if isinstance(qa_pair_id, str) and qa_pair_id:
        gt_item = gt_by_id.get(qa_pair_id)
        if gt_item is not None:
            return gt_item, qa_pair_id
        return None, qa_pair_id

    context_index = result.get("context_index")
    query_index = result.get("query_index")
    if isinstance(context_index, int) and isinstance(query_index, int):
        gt_item = gt_by_pair.get((context_index, query_index))
        if gt_item is not None:
            return gt_item, gt_item.get("qa_pair_id")

    return None, None


def _resolve_submission_key(result: dict[str, Any]) -> tuple[int, int] | str | None:
    qa_pair_id = result.get("qa_pair_id")
    if isinstance(qa_pair_id, str) and qa_pair_id:
        return qa_pair_id

    context_index = result.get("context_index")
    query_index = result.get("query_index")
    if isinstance(context_index, int) and isinstance(query_index, int):
        return (context_index, query_index)

    return None


def _resolve_pair_task_type(ground_truth: dict[str, Any], item: dict[str, Any]) -> str:
    task_type = item.get("task_type") or ground_truth.get("task_type")
    return str(task_type or "unknown")


def _resolve_pair_sub_dataset(ground_truth: dict[str, Any], item: dict[str, Any]) -> str:
    del ground_truth
    sub_dataset = item.get("sub_dataset") or "default"
    return str(sub_dataset)


def _resolve_pair_metric_group(ground_truth: dict[str, Any], item: dict[str, Any]) -> str:
    del ground_truth
    metric_group = item.get("metric_group") or item.get("sub_dataset") or "default"
    return str(metric_group)


def _ground_truth_scope(
    ground_truth_pairs: Iterable[dict[str, Any]],
) -> tuple[set[str], set[tuple[int, int]]]:
    qa_pair_ids = {
        str(item["qa_pair_id"])
        for item in ground_truth_pairs
        if isinstance(item.get("qa_pair_id"), str) and item.get("qa_pair_id")
    }
    pair_indices = {
        (item.get("context_index"), item.get("query_index"))
        for item in ground_truth_pairs
        if isinstance(item.get("context_index"), int) and isinstance(item.get("query_index"), int)
    }
    return qa_pair_ids, pair_indices


def _filter_submission_results_for_ground_truth(
    ground_truth_pairs: list[dict[str, Any]],
    submission_results: list[dict[str, Any]],
    known_ground_truth_pairs: list[dict[str, Any]] | None = None,
) -> tuple[list[dict[str, Any]], list[str]]:
    if not submission_results:
        return [], []
    valid_ids, valid_pairs = _ground_truth_scope(ground_truth_pairs)
    known_ids, known_pairs = _ground_truth_scope(known_ground_truth_pairs or ground_truth_pairs)

    # Keep only rows that can possibly belong to the current task bundle.
    filtered: list[dict[str, Any]] = []
    unknown_submission_ids: list[str] = []
    for result in submission_results:
        qa_pair_id = result.get("qa_pair_id")
        if isinstance(qa_pair_id, str) and qa_pair_id in valid_ids:
            filtered.append(result)
            continue
        if isinstance(qa_pair_id, str) and qa_pair_id:
            if qa_pair_id not in known_ids:
                unknown_submission_ids.append(qa_pair_id)
            continue
        context_index = result.get("context_index")
        query_index = result.get("query_index")
        if isinstance(context_index, int) and isinstance(query_index, int):
            if (context_index, query_index) in valid_pairs:
                filtered.append(result)
                continue
            if (context_index, query_index) not in known_pairs:
                unknown_submission_ids.append(f"context_index={context_index},query_index={query_index}")
    return filtered, unknown_submission_ids


def _metric_sort_key(metric_name: str) -> tuple[int, int | str]:
    if metric_name.startswith("recall@"):
        try:
            return (0, int(metric_name.split("@", maxsplit=1)[1]))
        except ValueError:
            return (0, metric_name)
    return (1, metric_name)


def align_pairs(
    ground_truth_pairs: list[dict[str, Any]],
    submission_results: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[str], set[str]]:
    gt_by_id = _build_lookup(ground_truth_pairs, "qa_pair_id")
    gt_by_pair = _build_pair_lookup(ground_truth_pairs)
    aligned: list[dict[str, Any]] = []
    unmatched_submission_ids: list[str] = []
    matched_qa_pair_ids: set[str] = set()
    seen_submission_keys: set[tuple[int, int] | str] = set()

    for result in submission_results:
        submission_key = _resolve_submission_key(result)
        if submission_key is not None and submission_key in seen_submission_keys:
            # Ignore repeated rows here and report them later via validation issues.
            continue
        if submission_key is not None:
            seen_submission_keys.add(submission_key)

        gt_item, qa_pair_id = _resolve_ground_truth_item(result, gt_by_id, gt_by_pair)
        if gt_item is None:
            if qa_pair_id:
                unmatched_submission_ids.append(qa_pair_id)
            continue
        matched_qa_pair_ids.add(str(gt_item.get("qa_pair_id")))
        aligned.append(
            {
                "qa_pair_id": gt_item.get("qa_pair_id"),
                "task_type": gt_item.get("task_type"),
                "sub_dataset": gt_item.get("sub_dataset"),
                "metric_group": gt_item.get("metric_group"),
                "prediction": result.get("answer", ""),
                "ground_truth": gt_item.get("answer", []),
                "question": gt_item.get("question"),
                "question_type": gt_item.get("question_type"),
                "context_index": gt_item.get("context_index"),
                "query_index": gt_item.get("query_index"),
                "metrics": {},
            }
        )

    return aligned, unmatched_submission_ids, matched_qa_pair_ids


def _score_metric(
    metric_name: str,
    prediction: Any,
    ground_truths: list[str],
    question: str | None = None,
    question_type: str | None = None,
    judge_client: JudgeClient | None = None,
    cache_context: dict[str, object] | None = None,
) -> dict[str, float]:
    prediction_text = _prediction_to_text(prediction)
    if metric_name == "exact_match":
        return {
            "exact_match": metric_max_over_ground_truths(
                exact_match_score,
                prediction_text,
                ground_truths,
            )
        }
    if metric_name == "substring_exact_match":
        return {
            "substring_exact_match": metric_max_over_ground_truths(
                substring_exact_match_score,
                prediction_text,
                ground_truths,
            )
        }
    if metric_name == "f1":
        return {
            "f1": max(
                f1_score(prediction_text, ground_truth)["f1"]
                for ground_truth in ground_truths
            ) if ground_truths else 0.0
        }
    if metric_name == "rougeL_f1":
        return {
            "rougeL_f1": max(
                rouge_l_scores(prediction_text, ground_truth)["rougeL_f1"]
                for ground_truth in ground_truths
            ) if ground_truths else 0.0
        }
    if metric_name == "rougeL_recall":
        return {
            "rougeL_recall": max(
                rouge_l_scores(prediction_text, ground_truth)["rougeL_recall"]
                for ground_truth in ground_truths
            ) if ground_truths else 0.0
        }
    if metric_name == "summary_fact_f1":
        return {
            "summary_fact_f1": max(
                summary_fact_consistency_score(prediction_text, ground_truth)["summary_fact_f1"]
                for ground_truth in ground_truths
            ) if ground_truths else 0.0
        }
    if metric_name == "element_recall":
        return {
            "element_recall": element_recall_score(prediction_text, ground_truths)["element_recall"]
        }
    if metric_name.startswith("recall@"):
        k = int(metric_name.split("@", maxsplit=1)[1])
        return {
            metric_name: recall_at_k_from_prediction(
                prediction=prediction,
                ground_truth_items=ground_truths,
                k=k,
            )
        }
    if metric_name == "llm_judge_qa":
        if judge_client is None:
            raise ValueError("LLM judge metric requested but judge client is not configured.")
        return {
            "llm_judge_qa": float(
                judge_qa_answer(
                    question=question or "",
                    ground_truth=ground_truths,
                    prediction=prediction_text,
                    question_type=question_type,
                    client=judge_client,
                    cache_context=cache_context,
                )
            )
        }
    if metric_name == "llm_judge_summary":
        if judge_client is None:
            raise ValueError("LLM judge metric requested but judge client is not configured.")
        return {
            "llm_judge_summary": judge_summary(
                prediction=prediction_text,
                references=ground_truths,
                client=judge_client,
                cache_context=cache_context,
            )["llm_judge_summary"]
        }
    raise NotImplementedError(f"Metric `{metric_name}` is not implemented yet.")


def _prediction_to_text(prediction: Any) -> str:
    if isinstance(prediction, str):
        return prediction
    if isinstance(prediction, list):
        return "\n".join(str(item) for item in prediction)
    return str(prediction)


def _merge_metric_dicts(primary: dict[str, float], secondary: dict[str, float]) -> dict[str, float]:
    merged = dict(primary)
    for key, value in secondary.items():
        merged[key] = max(merged.get(key, 0.0), value)
    return merged


def score_single_query(
    prediction: Any,
    ground_truth: list[str] | str,
    metric_names: list[str],
    enable_post_process: bool = True,
    question: str | None = None,
    question_type: str | None = None,
    judge_client: JudgeClient | None = None,
    cache_context: dict[str, object] | None = None,
) -> dict[str, float]:
    ground_truths = ensure_text_list(ground_truth)
    all_scores: dict[str, float] = {}

    # We score the raw answer first, then optionally the parsed answer variant,
    # and keep the better result to reduce formatting-only penalties.
    parsed_prediction = parse_output(prediction) if enable_post_process and isinstance(prediction, str) else prediction
    use_parsed = bool(parsed_prediction and parsed_prediction != prediction)

    for metric_name in metric_names:
        metric_cache_context = dict(cache_context or {})
        metric_cache_context["metric_name"] = metric_name
        metric_cache_context["prediction_variant"] = "raw"
        raw_scores = _score_metric(
            metric_name,
            prediction,
            ground_truths,
            question=question,
            question_type=question_type,
            judge_client=judge_client,
            cache_context=metric_cache_context,
        )
        if use_parsed:
            parsed_cache_context = dict(metric_cache_context)
            parsed_cache_context["prediction_variant"] = "parsed"
            parsed_scores = _score_metric(
                metric_name,
                parsed_prediction,
                ground_truths,
                question=question,
                question_type=question_type,
                judge_client=judge_client,
                cache_context=parsed_cache_context,
            )
            raw_scores = _merge_metric_dicts(raw_scores, parsed_scores)
        all_scores.update(raw_scores)

    return all_scores


def build_report(
    ground_truth: dict[str, Any],
    submission_name: str,
    aligned_pairs: list[dict[str, Any]],
    validation_issues: list[dict[str, Any]],
    answered_queries: int,
) -> dict[str, Any]:
    metric_scores = aggregate_metrics(aligned_pairs)
    report_sub_dataset = ground_truth.get("sub_dataset")
    if report_sub_dataset is None:
        report_sub_dataset = next(
            (
                item.get("sub_dataset")
                for item in ground_truth.get("qa_pairs", [])
                if item.get("sub_dataset")
            ),
            None,
        )
    # Keep per-query output compact so the report is readable for humans.
    query_scores = [
        {
            "qa_pair_id": item.get("qa_pair_id"),
            "sub_dataset": item.get("sub_dataset"),
            "metric_group": item.get("metric_group"),
            "question_type": item.get("question_type"),
            "missing": bool(item.get("missing", False)),
            "metrics": item.get("metrics", {}),
        }
        for item in aligned_pairs
    ]
    applied_metrics = sorted(
        {
            metric_name
            for item in aligned_pairs
            for metric_name in item.get("metrics", {}).keys()
        },
        key=_metric_sort_key,
    )
    total_queries = len(ground_truth.get("qa_pairs", []))
    return {
        "submission_name": submission_name,
        "task_type": ground_truth.get("task_type"),
        "sub_dataset": report_sub_dataset,
        "metric_scores": metric_scores,
        "applied_metrics": applied_metrics,
        "total_queries": total_queries,
        "answered_queries": answered_queries,
        "missing_queries": max(total_queries - answered_queries, 0),
        "validation_issue_count": len(validation_issues),
        "validation_issues": validation_issues,
        "query_scores": query_scores,
    }


def _build_missing_pair(
    gt_item: dict[str, Any],
    metric_names: list[str],
) -> dict[str, Any]:
    return {
        "qa_pair_id": gt_item.get("qa_pair_id"),
        "task_type": gt_item.get("task_type"),
        "sub_dataset": gt_item.get("sub_dataset"),
        "metric_group": gt_item.get("metric_group"),
        "prediction": "",
        "ground_truth": gt_item.get("answer", []),
        "question": gt_item.get("question"),
        "question_type": gt_item.get("question_type"),
        "context_index": gt_item.get("context_index"),
        "query_index": gt_item.get("query_index"),
        "metrics": {metric_name: 0.0 for metric_name in metric_names},
        "missing": True,
    }


def _score_aligned_pair(
    ground_truth: dict[str, Any],
    submission: dict[str, Any],
    aligned_pair: dict[str, Any],
    enable_judge: bool,
    judge_client: JudgeClient | None,
    judge_metric_registry: Mapping[tuple[str, str], Sequence[str]] | None = None,
) -> dict[str, float]:
    metric_names = resolve_metrics(
        task_type=_resolve_pair_task_type(ground_truth, aligned_pair),
        sub_dataset=_resolve_pair_metric_group(ground_truth, aligned_pair),
        enable_judge=enable_judge,
        judge_metric_registry=judge_metric_registry,
    )
    cache_context = {
        "submission_name": submission.get("_submission_name", "unknown_submission"),
        "task_type": _resolve_pair_task_type(ground_truth, aligned_pair),
        "sub_dataset": _resolve_pair_sub_dataset(ground_truth, aligned_pair),
        "metric_group": _resolve_pair_metric_group(ground_truth, aligned_pair),
        "qa_pair_id": aligned_pair.get("qa_pair_id"),
        "question_type": aligned_pair.get("question_type"),
        "question": aligned_pair.get("question"),
        "prediction": str(aligned_pair["prediction"]),
        "ground_truth": aligned_pair.get("ground_truth"),
    }
    return score_single_query(
        prediction=aligned_pair["prediction"],
        ground_truth=aligned_pair["ground_truth"],
        metric_names=metric_names,
        question=aligned_pair.get("question"),
        question_type=aligned_pair.get("question_type"),
        judge_client=judge_client,
        cache_context=cache_context,
    )


def _score_aligned_pairs(
    ground_truth: dict[str, Any],
    submission: dict[str, Any],
    aligned_pairs: list[dict[str, Any]],
    enable_judge: bool,
    judge_client: JudgeClient | None,
    judge_config: JudgeConfig | None,
    judge_metric_registry: Mapping[tuple[str, str], Sequence[str]] | None = None,
) -> None:
    concurrency = max((judge_config.concurrency if judge_config else 1), 1)
    if judge_client is None or concurrency == 1 or len(aligned_pairs) <= 1:
        for aligned_pair in aligned_pairs:
            aligned_pair["metrics"] = _score_aligned_pair(
                ground_truth=ground_truth,
                submission=submission,
                aligned_pair=aligned_pair,
                enable_judge=enable_judge,
                judge_client=judge_client,
                judge_metric_registry=judge_metric_registry,
            )
        return

    with ThreadPoolExecutor(max_workers=concurrency) as executor:
        futures = {
            executor.submit(
                _score_aligned_pair,
                ground_truth,
                submission,
                aligned_pair,
                enable_judge,
                judge_client,
                judge_metric_registry,
            ): aligned_pair
            for aligned_pair in aligned_pairs
        }
        for future in as_completed(futures):
            futures[future]["metrics"] = future.result()


def fill_missing_pairs(
    ground_truth: dict[str, Any],
    ground_truth_pairs: list[dict[str, Any]],
    aligned_pairs: list[dict[str, Any]],
    matched_qa_pair_ids: set[str],
    enable_judge: bool = False,
    judge_metric_registry: Mapping[tuple[str, str], Sequence[str]] | None = None,
) -> list[dict[str, Any]]:
    completed_pairs = list(aligned_pairs)
    for gt_item in ground_truth_pairs:
        qa_pair_id = str(gt_item.get("qa_pair_id"))
        if qa_pair_id in matched_qa_pair_ids:
            continue
        # Missing questions are materialized explicitly so downstream aggregation
        # and report rendering can treat them the same as answered questions.
        metric_names = resolve_metrics(
            task_type=_resolve_pair_task_type(ground_truth, gt_item),
            sub_dataset=_resolve_pair_metric_group(ground_truth, gt_item),
            enable_judge=enable_judge,
            judge_metric_registry=judge_metric_registry,
        )
        completed_pairs.append(_build_missing_pair(gt_item, metric_names))
    return completed_pairs


def score_submission(
    ground_truth_path: Path,
    submission_path: Path,
    output_path: Path,
    pretty: bool = False,
    enable_judge: bool = False,
    judge_config_path: Path | None = None,
    scorer_config_path: Path | None = None,
    judge_metric_registry: Mapping[tuple[str, str], Sequence[str]] | None = None,
    known_ground_truth_pairs: list[dict[str, Any]] | None = None,
    report_unknown_scope_issues: bool = True,
) -> dict[str, Any]:
    ground_truth = load_ground_truth(ground_truth_path)
    submission = load_submission(submission_path)
    submission_name = _submission_output_dir_name(submission_path)
    submission["_submission_name"] = submission_name
    scorer_config = None if judge_metric_registry is not None else load_scorer_config(scorer_config_path)
    effective_judge_metric_registry = (
        judge_metric_registry
        if judge_metric_registry is not None
        else scorer_config.judge_metric_registry
    )

    validate_ground_truth_schema(ground_truth)
    validate_submission_schema(submission)

    # A team submission can contain answers for multiple task bundles, so we
    # narrow it to the rows relevant to the current ground-truth file first.
    # When a bundle-wide answer scope is available, rows for other tasks are
    # ignored here while truly unknown keys are still surfaced as validation
    # issues instead of being silently dropped.
    relevant_submission_results, unknown_scope_ids = _filter_submission_results_for_ground_truth(
        ground_truth_pairs=ground_truth["qa_pairs"],
        submission_results=submission["results"],
        known_ground_truth_pairs=known_ground_truth_pairs,
    )
    query_metric_names = [
        resolve_metrics(
            task_type=_resolve_pair_task_type(ground_truth, item),
            sub_dataset=_resolve_pair_metric_group(ground_truth, item),
            enable_judge=enable_judge,
            judge_metric_registry=effective_judge_metric_registry,
        )
        for item in ground_truth["qa_pairs"]
    ]
    judge_client: JudgeClient | None = None
    judge_config: JudgeConfig | None = None
    if any(
        metric.startswith("llm_judge_")
        for metric_names in query_metric_names
        for metric in metric_names
    ):
        # Create the judge client lazily so rule-only tasks do not require
        # external API configuration.
        if judge_config_path is None:
            raise ValueError("Judge-enabled metrics require `judge_config_path`.")
        judge_config = load_judge_config(judge_config_path)
        if not judge_config.enabled:
            raise ValueError("Judge config is disabled. Set `enabled: true` before using `--enable-judge`.")
        judge_client = JudgeClient(judge_config)

    aligned_pairs, unmatched_submission_ids, matched_qa_pair_ids = align_pairs(
        ground_truth_pairs=ground_truth["qa_pairs"],
        submission_results=relevant_submission_results,
    )
    if report_unknown_scope_issues:
        unmatched_submission_ids.extend(unknown_scope_ids)
    _score_aligned_pairs(
        ground_truth=ground_truth,
        submission=submission,
        aligned_pairs=aligned_pairs,
        enable_judge=enable_judge,
        judge_client=judge_client,
        judge_config=judge_config,
        judge_metric_registry=effective_judge_metric_registry,
    )
    scored_pairs = fill_missing_pairs(
        ground_truth=ground_truth,
        ground_truth_pairs=ground_truth["qa_pairs"],
        aligned_pairs=aligned_pairs,
        matched_qa_pair_ids=matched_qa_pair_ids,
        enable_judge=enable_judge,
        judge_metric_registry=effective_judge_metric_registry,
    )
    validation_issues = collect_submission_issues(
        ground_truth_pairs=ground_truth["qa_pairs"],
        submission_results=relevant_submission_results,
        unmatched_submission_ids=unmatched_submission_ids,
        matched_submission_count=len(matched_qa_pair_ids),
    )
    report = build_report(
        ground_truth=ground_truth,
        submission_name=submission_name,
        aligned_pairs=scored_pairs,
        validation_issues=validation_issues,
        answered_queries=len(matched_qa_pair_ids),
    )
    for query in report.get("query_scores", []):
        if isinstance(query, dict):
            query["score"] = compute_query_score(
                query=query,
                report=report,
                metric_group_weights=getattr(scorer_config, "metric_group_weights", None),
                metric_weights=getattr(scorer_config, "metric_weights", None),
            )
    write_json(output_path, report, pretty=pretty)
    return report


def _iter_ground_truth_files(ground_truth_root: Path) -> list[Path]:
    # Prefer clear reference data names, while keeping older answer layouts
    # compatible for existing callers.
    for filename in ("answers.json", "standard_answers.json", "answer_key.json"):
        preferred = sorted(ground_truth_root.glob(f"**/{filename}"))
        if preferred:
            return preferred
    return sorted(path for path in ground_truth_root.glob("**/*.json") if path.is_file())


def _task_output_dir_name(task_type: str | None) -> str:
    mapping = {
        "Accurate_Retrieval": "accurate_retrieval",
        "Conflict_Resolution": "conflict_resolution",
        "Long_Range_Understanding": "long_range_understanding",
        "Test_Time_Learning": "test_time_learning",
    }
    return mapping.get(str(task_type or ""), str(task_type or "unknown_task").lower())


def _submission_output_dir_name(submission_path: Path) -> str:
    if submission_path.name == "submission.json" and submission_path.parent.name:
        return submission_path.parent.name
    return submission_path.stem


def score_submission_bundle(
    ground_truth_dir: Path,
    submission_path: Path,
    output_dir: Path,
    pretty: bool = False,
    enable_judge: bool = False,
    judge_config_path: Path | None = None,
    scorer_config_path: Path | None = None,
) -> dict[str, Any]:
    submission = load_submission(submission_path)
    validate_submission_schema(submission)
    scorer_config = load_scorer_config(scorer_config_path)
    submission_output_dir = str(submission.get("team_id") or _submission_output_dir_name(submission_path))
    team_id = submission_output_dir
    submission["_submission_name"] = submission_output_dir

    ground_truth_files = _iter_ground_truth_files(ground_truth_dir)
    ground_truth_payloads = [
        (ground_truth_path, load_ground_truth(ground_truth_path))
        for ground_truth_path in ground_truth_files
    ]
    known_ground_truth_pairs = [
        item
        for _, ground_truth in ground_truth_payloads
        for item in ground_truth.get("qa_pairs", [])
        if isinstance(item, dict)
    ]

    reports: list[dict[str, Any]] = []
    report_paths: list[str] = []
    for index, (ground_truth_path, ground_truth) in enumerate(ground_truth_payloads):
        # Reuse the single-task scorer so bundle mode stays thin and predictable.
        task_output_path = (
            output_dir
            / submission_output_dir
            / _task_output_dir_name(ground_truth.get("task_type"))
            / "score.json"
        )
        report = score_submission(
            ground_truth_path=ground_truth_path,
            submission_path=submission_path,
            output_path=task_output_path,
            pretty=pretty,
            enable_judge=enable_judge,
            judge_config_path=judge_config_path,
            judge_metric_registry=scorer_config.judge_metric_registry,
            known_ground_truth_pairs=known_ground_truth_pairs,
            report_unknown_scope_issues=index == 0,
        )
        reports.append(report)
        report_paths.append(task_output_path.as_posix())

    summary = build_team_summary(
        reports=reports,
        report_paths=report_paths,
        task_weights=scorer_config.task_weights,
        metric_weights=scorer_config.metric_weights,
        metric_group_weights=scorer_config.metric_group_weights,
    )
    summary["team_id"] = team_id
    summary_path = output_dir / submission_output_dir / "summary.json"
    write_json(summary_path, summary, pretty=pretty)

    return {
        "submission_name": submission_output_dir,
        "team_id": team_id,
        "total_tasks": len(reports),
        "report_paths": report_paths,
        "summary_path": summary_path.as_posix(),
        "summary": summary,
    }


def _iter_submission_files(submissions_dir: Path) -> list[Path]:
    return sorted(path for path in submissions_dir.glob("*.json") if path.is_file())


def score_submissions_directory(
    ground_truth_path: Path,
    submissions_dir: Path,
    output_dir: Path,
    pretty: bool = False,
    enable_judge: bool = False,
    judge_config_path: Path | None = None,
    scorer_config_path: Path | None = None,
) -> dict[str, Any]:
    scorer_config = load_scorer_config(scorer_config_path)
    reports: list[dict[str, Any]] = []
    report_paths: list[str] = []

    for submission_path in _iter_submission_files(submissions_dir):
        # Batch mode writes one report per submission and then derives a leaderboard.
        output_path = output_dir / f"{submission_path.stem}.score_report.json"
        report = score_submission(
            ground_truth_path=ground_truth_path,
            submission_path=submission_path,
            output_path=output_path,
            pretty=pretty,
            enable_judge=enable_judge,
            judge_config_path=judge_config_path,
            judge_metric_registry=scorer_config.judge_metric_registry,
        )
        reports.append(report)
        report_paths.append(str(output_path))

    leaderboard = compute_leaderboard(
        reports,
        task_weights=scorer_config.task_weights,
        metric_weights=scorer_config.metric_weights,
        metric_group_weights=scorer_config.metric_group_weights,
    )
    summary = generate_leaderboard_summary(leaderboard)

    leaderboard_json = {
        "ground_truth": str(ground_truth_path),
        "submissions_dir": str(submissions_dir),
        "total_submissions": len(reports),
        "leaderboard": leaderboard,
        "report_paths": report_paths,
    }
    write_json(output_dir / "leaderboard.json", leaderboard_json, pretty=pretty)
    write_text(output_dir / "leaderboard.txt", summary)

    return leaderboard_json
