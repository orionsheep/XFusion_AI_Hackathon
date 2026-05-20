from __future__ import annotations

import argparse
import json
from pathlib import Path
import time
import warnings

warnings.filterwarnings("ignore", message="urllib3 v2 only supports OpenSSL")

import uvicorn

from bid_aggregator.config import LLMConfigError, load_config
from bid_aggregator.doctor import run_doctor
from bid_aggregator.intent_agent import parse_intent_with_agent
from bid_aggregator.scheduler import create_scheduler, sync_jobs_from_storage
from bid_aggregator.service import register_schedule, run_query
from bid_aggregator.storage import Storage


def main() -> None:
    parser = argparse.ArgumentParser(description="招投标信息聚合工具")
    parser.add_argument("--config", default="config.json", help="配置文件路径，默认 config.json")
    sub = parser.add_subparsers(dest="command", required=True)

    run_parser = sub.add_parser("run", help="立即抓取并生成 Word")
    run_parser.add_argument("query", help="自然语言问题")
    run_parser.add_argument("--incremental", action="store_true", help="仅输出未推送过的新内容")

    schedule_parser = sub.add_parser("schedule", help="创建定时任务")
    schedule_parser.add_argument("query", help="自然语言问题")

    sub.add_parser("tasks", help="列出定时任务")
    sub.add_parser("worker", help="启动定时任务进程")

    doctor_parser = sub.add_parser("doctor", help="运行依赖、模型、登录态和来源体检")
    doctor_parser.add_argument("--config", dest="doctor_config", default=None, help="配置文件路径，默认沿用全局 --config")
    doctor_parser.add_argument("--no-network", action="store_true", help="跳过模型端点和来源网络 smoke")
    doctor_parser.add_argument("--skip-source-smoke", action="store_true", help="只检查模型端点，不检查公开来源 smoke")

    web_parser = sub.add_parser("web", help="启动 Web UI")
    web_parser.add_argument("--host", default="127.0.0.1")
    web_parser.add_argument("--port", type=int, default=8000)

    parse_parser = sub.add_parser("parse", help="仅解析意图")
    parse_parser.add_argument("query")

    args = parser.parse_args()
    if args.command == "run":
        try:
            result = run_query(args.query, config_path=args.config, incremental=args.incremental)
        except LLMConfigError as exc:
            raise SystemExit(str(exc)) from exc
        print(json.dumps(_result_payload(result), ensure_ascii=False, indent=2))
    elif args.command == "schedule":
        try:
            task_id = register_schedule(args.query, config_path=args.config)
        except LLMConfigError as exc:
            raise SystemExit(str(exc)) from exc
        print(f"已创建定时任务：{task_id}")
        print("在 Web 模式下会由内置调度器自动执行；CLI 场景可启动 python main.py worker 独立执行。")
    elif args.command == "tasks":
        config = load_config(args.config)
        storage = Storage(config.get("database", "data/state.db"))
        print(json.dumps(storage.list_tasks(), ensure_ascii=False, indent=2))
    elif args.command == "doctor":
        config_path = args.doctor_config or args.config
        payload = run_doctor(
            config_path=config_path,
            smoke=not args.no_network,
            source_smoke=(not args.no_network and not args.skip_source_smoke),
        )
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    elif args.command == "worker":
        try:
            scheduler = create_scheduler(args.config)
        except LLMConfigError as exc:
            raise SystemExit(str(exc)) from exc
        scheduler.start()
        print("定时任务进程已启动（每30秒热同步任务），按 Ctrl+C 退出。")
        last_sync = time.monotonic()
        try:
            while True:
                time.sleep(1)
                if time.monotonic() - last_sync >= 30:
                    sync_jobs_from_storage(scheduler, args.config)
                    last_sync = time.monotonic()
        except KeyboardInterrupt:
            scheduler.shutdown()
    elif args.command == "web":
        uvicorn.run("web_app:app", host=args.host, port=args.port, reload=False)
    elif args.command == "parse":
        config = load_config(args.config)
        parsed = parse_intent_with_agent(args.query, config)
        intent = parsed.intent
        print(
            json.dumps(
                {
                    "raw_query": intent.raw_query,
                    "keyword": intent.keyword,
                    "region": intent.region,
                    "province": intent.province,
                    "city": intent.city,
                    "district": intent.district,
                    "start_date": intent.start_date.isoformat(),
                    "end_date": intent.end_date.isoformat(),
                    "frequency": intent.frequency,
                    "send_time": intent.send_time,
                    "task_id": intent.task_id,
                    "parse_source": parsed.parse_source,
                    "model": parsed.model,
                    "confidence": parsed.confidence,
                    "fallback_reason": parsed.fallback_reason,
                    "elapsed_seconds": parsed.elapsed_seconds,
                    "steps": [
                        {"name": step.name, "status": step.status, "detail": step.detail}
                        for step in parsed.steps
                    ],
                },
                ensure_ascii=False,
                indent=2,
            )
        )


def _result_payload(result) -> dict:
    output = Path(result.output_path)
    return {
        "query": result.intent.raw_query,
        "intent": {
            "keyword": result.intent.keyword,
            "region": result.intent.region,
            "province": getattr(result.intent, "province", None),
            "city": getattr(result.intent, "city", None),
            "district": getattr(result.intent, "district", None),
            "start_date": result.intent.start_date.isoformat(),
            "end_date": result.intent.end_date.isoformat(),
            "frequency": result.intent.frequency,
            "send_time": result.intent.send_time,
        },
        "records": len(result.records),
        "match_stats": {
            "raw": getattr(result, "raw_record_count", 0),
            "strict": getattr(result, "strict_record_count", len(result.records)),
            "fallback": getattr(result, "fallback_record_count", 0),
            "used_loose_fallback": getattr(result, "used_loose_fallback", False),
        },
        "output_path": result.output_path,
        "file_name": output.name,
        "file_size": output.stat().st_size if output.exists() else 0,
        "elapsed_seconds": result.elapsed_seconds,
        "sources": [
            {
                "source": item.source,
                "records": len(item.records),
                "authenticated": item.authenticated,
                "requires_login": item.requires_login,
                "auth_note": (
                    "登录源：Cookie 已配置"
                    if item.requires_login and item.authenticated
                    else ("登录源：未配置 Cookie" if item.requires_login else "公开源")
                ),
                "error": item.error,
                "status": "failed" if item.error else ("empty" if not item.records else "success"),
                "search_strategy": getattr(item, "search_strategy", None),
                "authority_tier": getattr(item, "authority_tier", None),
                "coverage": getattr(item, "coverage", None),
                "matched_region": getattr(item, "matched_region", None),
                "smoke_status": getattr(item, "smoke_status", None),
            }
            for item in result.source_results
        ],
        "agent": _agent_payload(result.agent_trace),
    }


def _agent_payload(trace) -> dict:
    if not trace:
        return {"enabled": False, "model": "", "summary": "", "steps": [], "error": None}
    return {
        "enabled": trace.enabled,
        "model": trace.model,
        "summary": trace.summary,
        "error": trace.error,
        "steps": [{"name": step.name, "status": step.status, "detail": step.detail} for step in trace.steps],
    }


if __name__ == "__main__":
    main()
