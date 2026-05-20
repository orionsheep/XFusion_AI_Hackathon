from __future__ import annotations

import argparse
import json
from pathlib import Path

from .executor import apply_plan, undo_run
from .llm import load_llm_config, test_llm_connection
from .models import OrganizationPlan
from .planner import generate_plan
from .profile import UserProfile
from .scanner import scan_directory
from .webapp import serve as serve_web


def main(argv: list[str] | None = None) -> int:
    parser = _parser()
    args = parser.parse_args(argv)

    if args.command == "analyze":
        analysis = scan_directory(args.root, enable_ocr=args.ocr)
        _write_json(args.output, analysis.to_dict())
        print(f"Analyzed {analysis.summary['total_files']} files.")
        return 0
    if args.command == "plan":
        profile = UserProfile.load(args.profile) if args.profile else _load_default_profile(args.root)
        llm_config = load_llm_config(args.llm_config) if args.llm else None
        plan = generate_plan(scan_directory(args.root, enable_ocr=args.ocr), profile=profile, llm_config=llm_config)
        _write_json(args.output, plan.to_dict())
        print(f"Generated {len(plan.moves)} move proposals.")
        return 0
    if args.command == "llm-test":
        result = test_llm_connection(load_llm_config(args.config))
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0 if result["ok"] else 1
    if args.command == "apply":
        plan = OrganizationPlan.from_dict(_read_json(args.plan))
        result = apply_plan(args.root, plan, confirm=args.yes)
        print(f"Applied plan. Run id: {result.run_id}" if result.executed else f"Dry run only. {len(result.operations)} operations planned.")
        return 0
    if args.command == "undo":
        result = undo_run(args.root, args.run_id)
        print(f"Undo complete for {result.run_id}: {len(result.operations)} operations.")
        return 0
    if args.command == "learn":
        plan = OrganizationPlan.from_dict(_read_json(args.plan))
        profile_path = Path(args.profile) if args.profile else _default_profile_path(args.root)
        profile = UserProfile.load(profile_path)
        for move in plan.moves:
            profile.learn_from_acceptance(move)
        profile.save(profile_path)
        print(f"Updated profile: {profile_path}")
        return 0
    if args.command == "web":
        serve_web(args.host, args.port, auth_token=args.auth_token)
        return 0

    parser.print_help()
    return 2


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="safefile", description="Explainable, reversible AI file organizer.")
    subparsers = parser.add_subparsers(dest="command", required=True)

    analyze = subparsers.add_parser("analyze", help="Scan a directory and write analysis JSON.")
    analyze.add_argument("root")
    analyze.add_argument("--output", "-o", required=True)
    analyze.add_argument("--ocr", action="store_true", help="Extract text from images when OCR is available.")

    plan = subparsers.add_parser("plan", help="Generate an explainable organization plan.")
    plan.add_argument("root")
    plan.add_argument("--output", "-o", required=True)
    plan.add_argument("--profile")
    plan.add_argument("--llm", action="store_true", help="Use configured LLM semantic refinement.")
    plan.add_argument("--llm-config", help="Path to an LLM config JSON file.")
    plan.add_argument("--ocr", action="store_true", help="Extract text from images before planning when OCR is available.")

    llm_test = subparsers.add_parser("llm-test", help="Check configured LLM connectivity without exposing the API key.")
    llm_test.add_argument("--config", help="Path to an LLM config JSON file.")

    apply = subparsers.add_parser("apply", help="Apply a generated plan.")
    apply.add_argument("root")
    apply.add_argument("--plan", required=True)
    apply.add_argument("--yes", action="store_true", help="Actually move files. Omit for dry-run.")

    undo = subparsers.add_parser("undo", help="Undo a confirmed run.")
    undo.add_argument("root")
    undo.add_argument("--run-id", required=True)

    learn = subparsers.add_parser("learn", help="Learn keyword routes from accepted plan moves.")
    learn.add_argument("root")
    learn.add_argument("--plan", required=True)
    learn.add_argument("--profile")

    web = subparsers.add_parser("web", help="Run the browser-based chat UI.")
    web.add_argument("--host", default="127.0.0.1")
    web.add_argument("--port", type=int, default=8765)
    web.add_argument("--auth-token", help="Required when binding the Web API outside localhost.")
    return parser


def _write_json(path: str | Path, data: dict) -> None:
    output = Path(path)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def _read_json(path: str | Path) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def _default_profile_path(root: str | Path) -> Path:
    return Path(root).expanduser().resolve() / ".safefile_agent" / "profile.json"


def _load_default_profile(root: str | Path) -> UserProfile:
    return UserProfile.load(_default_profile_path(root))
