from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[1]
SRC = PROJECT_ROOT / "src"
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

from safefile_agent.planner import generate_plan
from safefile_agent.scanner import scan_directory


Check = Callable[[dict[str, Any]], bool]


def score_benchmark_suite(root: str | Path) -> dict[str, Any]:
    root_path = Path(root)
    analysis_by_scene = {}
    plan_by_scene = {}
    for scene in ("benchmark_small", "benchmark_risk", "benchmark_project", "benchmark_image_scale"):
        analysis = scan_directory(root_path / scene)
        analysis_by_scene[scene] = analysis
        plan_by_scene[scene] = generate_plan(analysis)

    checks = _expected_checks()
    details = []
    passed = 0
    context = {
        "analysis": analysis_by_scene,
        "plans": plan_by_scene,
        "moves": {
            scene: {move.source: move for move in plan.moves}
            for scene, plan in plan_by_scene.items()
        },
    }
    for name, check in checks:
        ok = check(context)
        passed += int(ok)
        details.append({"name": name, "passed": ok})

    total = len(checks)
    score = round((passed / total) * 100, 2) if total else 0.0
    return {
        "score": score,
        "passed": passed,
        "total": total,
        "runtime_uses_answer_key": _runtime_uses_answer_key(),
        "details": details,
    }


def _expected_checks() -> list[tuple[str, Check]]:
    return [
        _target("small invoice finance", "benchmark_small", "invoice_001.txt", "文档/财务"),
        _target("small bank statement finance", "benchmark_small", "bank_statement_2026.pdf", "文档/财务"),
        _target("small course study", "benchmark_small", "course_notes.md", "文档/学习"),
        _target("small syllabus study", "benchmark_small", "syllabus.pdf", "文档/学习"),
        _target("small offer letter career", "benchmark_small", "offer_letter.docx", "文档/求职"),
        _target("small meeting work", "benchmark_small", "meeting_report.txt", "文档/工作"),
        _target("small standup work", "benchmark_small", "standup_notes.txt", "文档/工作"),
        _target("small screenshot", "benchmark_small", "screenshot_001.png", "媒体/图片/截图"),
        _target("small screen capture", "benchmark_small", "screen_capture_001.png", "媒体/图片/截图"),
        _target("small archive", "benchmark_small", "backup.zip", "压缩包"),
        _risk("small stale archive review", "benchmark_small", "old_backup.zip", "review"),
        _target("small temporary review", "benchmark_small", "scratch.tmp", "待复核/临时文件"),
        _risk("risky double extension", "benchmark_risk", "invoice.pdf.exe", "review"),
        _flag("risky double-extension flag", "benchmark_risk", "invoice.pdf.exe", "double-extension"),
        _risk("risky powershell", "benchmark_risk", "cleanup.ps1", "review"),
        _risk("risky macro workbook", "benchmark_risk", "budget.xlsm", "review"),
        _target("duplicate reviewed", "benchmark_risk", "copy_b.txt", "待复核/重复文件"),
        _target("project script code", "benchmark_project", "Assets/Scripts/PlayerController.cs", "代码"),
        _target("project settings work", "benchmark_project", "ProjectSettings/ProjectVersion.txt", "文档/工作"),
        _target("project readme work", "benchmark_project", "README.md", "文档/工作"),
        _skipped("project skips generated Library", "benchmark_project", "Library"),
        _skipped("project skips generated Logs", "benchmark_project", "Logs"),
        _all_images("image scale screenshots", prefix="screenshot_", target_dir="媒体/图片/截图"),
        _all_images("image scale photos", prefix="photo_", target_dir="媒体/图片"),
    ]


def _target(name: str, scene: str, source: str, target_dir: str) -> tuple[str, Check]:
    def check(context: dict[str, Any]) -> bool:
        move = context["moves"][scene].get(source)
        return bool(move and move.target_dir == target_dir)

    return name, check


def _risk(name: str, scene: str, source: str, risk_level: str) -> tuple[str, Check]:
    def check(context: dict[str, Any]) -> bool:
        move = context["moves"][scene].get(source)
        return bool(move and move.risk_level == risk_level)

    return name, check


def _flag(name: str, scene: str, source: str, flag: str) -> tuple[str, Check]:
    def check(context: dict[str, Any]) -> bool:
        move = context["moves"][scene].get(source)
        return bool(move and flag in move.flags)

    return name, check


def _skipped(name: str, scene: str, skipped_dir: str) -> tuple[str, Check]:
    def check(context: dict[str, Any]) -> bool:
        analysis = context["analysis"][scene]
        return skipped_dir in analysis.summary.get("skipped_dirs", [])

    return name, check


def _all_images(name: str, prefix: str, target_dir: str) -> tuple[str, Check]:
    def check(context: dict[str, Any]) -> bool:
        moves = [
            move
            for source, move in context["moves"]["benchmark_image_scale"].items()
            if Path(source).name.startswith(prefix)
        ]
        return bool(moves) and all(move.target_dir == target_dir and move.risk_level == "safe" for move in moves)

    return name, check


def _runtime_uses_answer_key() -> bool:
    planner_source = (SRC / "safefile_agent" / "planner.py").read_text(encoding="utf-8")
    return "score_benchmark_suite" in planner_source or "_expected_checks" in planner_source


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Score SafeFile Agent benchmark scenes.")
    parser.add_argument("root", nargs="?", default="demo_benchmarks")
    args = parser.parse_args()
    print(json.dumps(score_benchmark_suite(args.root), ensure_ascii=False, indent=2))
