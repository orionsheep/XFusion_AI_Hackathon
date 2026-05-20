from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Callable

from memory_agent.models import AnswerTrace, Question
from memory_agent.solver import HybridMemorySolver, TASKS


def load_questions(dataset_dir: Path) -> list[Question]:
    reference_dir = dataset_dir / "reference"
    questions: list[Question] = []
    for task in TASKS:
        path = reference_dir / task / "questions.json"
        if not path.exists():
            continue
        payload = json.loads(path.read_text(encoding="utf-8"))
        for item in payload.get("qa_pairs", []):
            questions.append(Question.from_payload(task, payload, item))
    return questions


def generate(
    dataset_dir: Path,
    output_path: Path,
    mode: str = "heuristic",
    debug_path: Path | None = None,
    isolation: str = "question",
    progress_callback: Callable[[int, int, Question, AnswerTrace], None] | None = None,
    allow_hermes_fallback: bool = True,
    raise_on_hermes_error: bool = False,
) -> dict:
    if mode not in {"heuristic", "hermes"}:
        raise ValueError(f"Unsupported generation mode {mode!r}. Use 'heuristic' or 'hermes'.")
    if isolation not in {"question", "context"}:
        raise ValueError(f"Unsupported isolation mode {isolation!r}. Use 'question' or 'context'.")
    solver = HybridMemorySolver(
        dataset_dir,
        mode=mode,
        isolation=isolation,
        allow_hermes_fallback=allow_hermes_fallback,
        raise_on_hermes_error=raise_on_hermes_error,
    )
    questions = load_questions(dataset_dir)
    traces = []
    total = len(questions)
    for index, question in enumerate(questions, start=1):
        import time

        started = time.time()
        trace = solver.solve(question)
        trace.metadata["solve_seconds"] = round(time.time() - started, 3)
        if raise_on_hermes_error and str(trace.strategy).startswith("hermes_error"):
            raise RuntimeError(f"Hermes Agent failed on {question.qa_pair_id}: {trace.notes}")
        traces.append(trace)
        if progress_callback is not None:
            progress_callback(index, total, question, trace)
    submission = {"results": [trace.to_submission_item() for trace in traces]}
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(submission, ensure_ascii=False, indent=2), encoding="utf-8")
    if debug_path:
        debug_path.parent.mkdir(parents=True, exist_ok=True)
        debug_path.write_text(json.dumps({"traces": [t.to_debug_dict() for t in traces]}, ensure_ascii=False, indent=2), encoding="utf-8")
    return submission


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Task 4 submission.json from dataset/reference.")
    parser.add_argument("--dataset", default="data/dataset", help="Path to the dataset directory.")
    parser.add_argument("--out", default="outputs/submission.json", help="Output submission path.")
    parser.add_argument("--mode", choices=["heuristic", "hermes"], default="heuristic",
                        help="heuristic=no answer key; hermes=Hermes LLM memory agent via HERMES_API_KEY.")
    parser.add_argument("--debug", default="outputs/debug_traces.json", help="Write retrieval traces for inspection. Use empty string to disable.")
    parser.add_argument("--isolation", choices=["question", "context"], default="question",
                        help="question=one physical memory library per qa_pair_id; context=legacy shared store with task/context filters.")
    args = parser.parse_args()

    debug_path = Path(args.debug) if args.debug else None
    submission = generate(
        Path(args.dataset),
        Path(args.out),
        mode=args.mode,
        debug_path=debug_path,
        isolation=args.isolation,
    )
    print(f"Wrote {len(submission['results'])} results to {args.out}")
    if debug_path:
        print(f"Wrote debug traces to {debug_path}")


if __name__ == "__main__":
    main()
