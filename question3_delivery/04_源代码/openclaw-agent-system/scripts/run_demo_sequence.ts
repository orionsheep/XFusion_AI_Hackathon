import { spawnSync } from "node:child_process";
import { existsSync, unlinkSync } from "node:fs";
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
const RUNNER = path.join(ROOT, "dist-js", "scripts", "run_agent_task.js");
const TASK = path.join(ROOT, "dist-js", "generated", "current_task.js");

interface DemoArgs {
  port: string;
  baud: number;
  log: string;
  clearLog: boolean;
}

function parseArgs(argv: string[]): DemoArgs {
  const args: DemoArgs = {
    port: "SIM",
    baud: 9600,
    log: path.join(ROOT, "logs", "dialogue.jsonl"),
    clearLog: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--port") {
      args.port = argv[++index] ?? args.port;
    } else if (token === "--baud") {
      args.baud = Number(argv[++index] ?? args.baud);
    } else if (token === "--log") {
      args.log = path.resolve(argv[++index] ?? args.log);
    } else if (token === "--clear-log") {
      args.clearLog = true;
    }
  }
  return args;
}

function demoCommands(port: string, baud: number): Array<[string, string[]]> {
  return [
    ["读取当前温湿度", [process.execPath, TASK, "read", "--port", port, "--baud", String(baud), "--sensor-addr", "AUTO"]],
    ["三色灯变红", [process.execPath, TASK, "light", "--port", port, "--baud", String(baud), "--color", "red", "--mode", "steady"]],
    [
      "绿色闪烁 5 次",
      [process.execPath, TASK, "light", "--port", port, "--baud", String(baud), "--color", "green", "--mode", "blink", "--count", "5"],
    ],
    [
      "三色灯变黄",
      [process.execPath, TASK, "light", "--port", port, "--baud", String(baud), "--color", "yellow", "--mode", "steady"],
    ],
    [
      "温度超过 25°C 时三色灯变红并报警，否则变绿",
      [
        process.execPath,
        TASK,
        "link",
        "--port",
        port,
        "--baud",
        String(baud),
        "--threshold",
        "25",
        "--above",
        "red",
        "--else",
        "green",
        "--alarm",
        "true",
        "--duration-sec",
        "3",
        "--once",
      ],
    ],
    ["评委现场自由指令：关闭三色灯", [process.execPath, TASK, "light", "--port", port, "--baud", String(baud), "--color", "off"]],
  ];
}

function main(): number {
  const args = parseArgs(process.argv.slice(2));
  if (args.clearLog && existsSync(args.log)) {
    unlinkSync(args.log);
  }

  const results: Record<string, unknown>[] = [];
  for (const [instruction, command] of demoCommands(args.port, args.baud)) {
    const completed = spawnSync(process.execPath, [RUNNER, "--instruction", instruction, "--log", args.log, "--", ...command], {
      cwd: ROOT,
      encoding: "utf8",
    });
    const payload = completed.stdout.trim() ? (JSON.parse(completed.stdout) as Record<string, unknown>) : { ok: false };
    payload.instruction = instruction;
    payload.returncode = completed.status;
    if (completed.stderr.trim()) {
      payload.runner_stderr = completed.stderr.trim();
    }
    results.push(payload);
    if (completed.status !== 0) {
      console.log(JSON.stringify({ ok: false, failed: instruction, results }));
      return completed.status ?? 1;
    }
  }

  console.log(JSON.stringify({ ok: true, port: args.port, log: args.log, results }));
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}
