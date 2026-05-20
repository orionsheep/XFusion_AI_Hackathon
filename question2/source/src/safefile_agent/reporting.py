from __future__ import annotations

import html
import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .models import FileOperation


def write_execution_report(root: Path, run_id: str, operations: list[FileOperation]) -> tuple[Path, Path]:
    reports_dir = root / ".safefile_agent" / "reports"
    reports_dir.mkdir(parents=True, exist_ok=True)
    payload = _report_payload(root, run_id, operations)
    json_path = reports_dir / f"{run_id}.json"
    html_path = reports_dir / f"{run_id}.html"
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    html_path.write_text(_report_html(payload), encoding="utf-8")
    return json_path, html_path


def _report_payload(root: Path, run_id: str, operations: list[FileOperation]) -> dict[str, Any]:
    by_status = Counter(operation.status for operation in operations)
    by_folder: dict[str, list[dict[str, str]]] = defaultdict(list)
    for operation in operations:
        folder = Path(operation.destination).parent.as_posix()
        if folder in {"", "."}:
            folder = "."
        by_folder[folder].append(operation.to_dict())
    return {
        "run_id": run_id,
        "root": str(root),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "summary": {
            "operation_count": len(operations),
            "statuses": dict(sorted(by_status.items())),
            "folder_count": len(by_folder),
        },
        "folders": [
            {
                "relative_dir": folder,
                "absolute_dir": str((root / folder).resolve()),
                "operation_count": len(items),
                "operations": items,
            }
            for folder, items in sorted(by_folder.items())
        ],
    }


def _report_html(payload: dict[str, Any]) -> str:
    folders = payload["folders"]
    folder_html = "\n".join(_folder_html(folder) for folder in folders) or "<p>No operations.</p>"
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>SafeFile Agent Report {html.escape(payload['run_id'])}</title>
  <style>
    body {{ margin: 24px; font-family: Segoe UI, Microsoft YaHei, sans-serif; color: #162033; background: #f3f6fa; }}
    main {{ max-width: 980px; margin: 0 auto; background: #fff; border: 1px solid #d9dee8; border-radius: 8px; padding: 22px; }}
    h1 {{ margin: 0 0 8px; font-size: 24px; }}
    .meta {{ color: #667085; margin-bottom: 18px; }}
    section {{ border-top: 1px solid #e6eaf0; padding-top: 14px; margin-top: 14px; }}
    h2 {{ font-size: 16px; margin: 0 0 8px; }}
    code {{ color: #0f615b; overflow-wrap: anywhere; }}
    table {{ border-collapse: collapse; width: 100%; margin-top: 8px; }}
    th, td {{ border: 1px solid #e6eaf0; padding: 8px; text-align: left; font-size: 13px; vertical-align: top; }}
    th {{ background: #f8fafc; }}
  </style>
</head>
<body>
  <main>
    <h1>SafeFile Agent 执行报告</h1>
    <div class="meta">Run ID: {html.escape(payload['run_id'])}<br>Root: <code>{html.escape(payload['root'])}</code><br>Created: {html.escape(payload['created_at'])}</div>
    <p>共处理 {payload['summary']['operation_count']} 项，涉及 {payload['summary']['folder_count']} 个目标文件夹。</p>
    {folder_html}
  </main>
</body>
</html>
"""


def _folder_html(folder: dict[str, Any]) -> str:
    rows = "\n".join(
        "<tr>"
        f"<td>{html.escape(operation['status'])}</td>"
        f"<td>{html.escape(operation['source'])}</td>"
        f"<td>{html.escape(operation['destination'])}</td>"
        f"<td>{html.escape(operation.get('reason', ''))}</td>"
        "</tr>"
        for operation in folder["operations"]
    )
    return f"""<section>
  <h2>{html.escape(folder['relative_dir'])} · {folder['operation_count']} 项</h2>
  <p><code>{html.escape(folder['absolute_dir'])}</code></p>
  <table>
    <thead><tr><th>状态</th><th>原路径</th><th>目标路径</th><th>依据</th></tr></thead>
    <tbody>{rows}</tbody>
  </table>
</section>"""
