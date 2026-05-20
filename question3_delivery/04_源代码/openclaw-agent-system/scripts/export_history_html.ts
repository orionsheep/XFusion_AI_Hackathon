import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

function findRoot(start: string): string {
  let current = start;
  while (current !== path.dirname(current)) {
    if (existsSync(path.join(current, "package.json")) && existsSync(path.join(current, "skills"))) {
      return current;
    }
    current = path.dirname(current);
  }
  return process.cwd();
}

const ROOT = findRoot(__dirname);
const DEFAULT_HTML_OUT = "/Users/mychanging/Desktop/HTML报告/xfusion-q3-real-hardware-history.html";

interface EventRecord {
  time?: string;
  instruction?: string;
  stage?: string;
  payload?: unknown;
}

function parseArgs(argv: string[]): { log: string; out: string } {
  const args = {
    log: path.join(ROOT, "logs", "dialogue.jsonl"),
    out: DEFAULT_HTML_OUT,
  };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--log") {
      args.log = path.resolve(argv[++index] ?? args.log);
    } else if (argv[index] === "--out") {
      args.out = path.resolve(argv[++index] ?? args.out);
    }
  }
  return args;
}

function loadEvents(file: string): EventRecord[] {
  if (!existsSync(file)) {
    return [];
  }
  return readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => {
      try {
        return JSON.parse(line) as EventRecord;
      } catch {
        return { stage: "invalid_json", payload: { raw: line } };
      }
    });
}

function cell(value: unknown): string {
  const text = typeof value === "object" && value !== null ? JSON.stringify(value, null, 2) : String(value ?? "");
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function summary(event: EventRecord): { temp: string; humidity: string; text: string } {
  const payload = event.payload as Record<string, unknown> | undefined;
  const task = payload?.task_output as Record<string, unknown> | undefined;
  if (task) {
    return {
      temp: String(task.temperature_c ?? ""),
      humidity: String(task.humidity_rh ?? ""),
      text: `ok=${task.ok ?? payload?.ok ?? ""} temp=${task.temperature_c ?? ""} humidity=${task.humidity_rh ?? ""} light=${task.light ?? ""}`,
    };
  }
  return { temp: "", humidity: "", text: payload ? JSON.stringify(payload) : "" };
}

function render(events: EventRecord[]): string {
  const rows = events
    .map((event, index) => {
      const item = summary(event);
      return `<tr><td>${index + 1}</td><td>${cell(event.time)}</td><td>${cell(event.instruction)}</td><td>${cell(event.stage)}</td><td>${cell(
        item.temp,
      )}</td><td>${cell(item.humidity)}</td><td><pre>${cell(item.text)}</pre></td></tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>AI Agent 工控板执行记录</title>
  <style>
    body { font-family: Arial, "Microsoft YaHei", sans-serif; margin: 24px; color: #1f2937; }
    h1 { font-size: 24px; margin-bottom: 4px; }
    .meta { color: #64748b; margin-bottom: 18px; }
    table { border-collapse: collapse; width: 100%; font-size: 13px; }
    th, td { border: 1px solid #d8dee9; padding: 8px; vertical-align: top; }
    th { background: #eef3f8; text-align: left; }
    pre { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: Consolas, monospace; }
  </style>
</head>
<body>
  <h1>AI Agent 工控板执行记录</h1>
  <div class="meta">Total events: ${events.length}. Source: logs/dialogue.jsonl</div>
  <table>
    <thead>
      <tr><th>#</th><th>时间</th><th>自然语言指令</th><th>阶段</th><th>温度°C</th><th>湿度%RH</th><th>摘要</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>
`;
}

function main(): number {
  const args = parseArgs(process.argv.slice(2));
  mkdirSync(path.dirname(args.out), { recursive: true });
  writeFileSync(args.out, render(loadEvents(args.log)), "utf8");
  console.log(args.out);
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}
