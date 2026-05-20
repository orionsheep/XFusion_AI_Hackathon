import { existsSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

interface AcceptanceArgs {
  hardware: "remote" | "local" | "sim";
  host: string;
  user: string;
  alarmTrack: number;
  alarmSeconds: number;
  includeAlarm: boolean;
}

interface StepResult {
  name: string;
  instruction: string;
  ok: boolean;
  action?: unknown;
  detail?: Record<string, unknown>;
  error?: string;
}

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

function parseArgs(argv: string[]): AcceptanceArgs {
  const args: AcceptanceArgs = {
    hardware: "remote",
    host: "192.168.1.101",
    user: "root",
    alarmTrack: 2,
    alarmSeconds: 2,
    includeAlarm: true,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = argv[index + 1];
    if (token === "--hardware") {
      if (next === "remote" || next === "local" || next === "sim") {
        args.hardware = next;
      }
      index += 1;
    } else if (token === "--host") {
      args.host = next ?? args.host;
      index += 1;
    } else if (token === "--user") {
      args.user = next ?? args.user;
      index += 1;
    } else if (token === "--alarm-track") {
      args.alarmTrack = Math.max(1, Number(next ?? args.alarmTrack));
      index += 1;
    } else if (token === "--alarm-seconds") {
      args.alarmSeconds = Math.max(0.5, Number(next ?? args.alarmSeconds));
      index += 1;
    } else if (token === "--skip-alarm") {
      args.includeAlarm = false;
    }
  }
  return args;
}

function lastJsonLine(stdout: string): Record<string, unknown> {
  for (const line of stdout.trim().split(/\r?\n/).reverse()) {
    try {
      return JSON.parse(line) as Record<string, unknown>;
    } catch {
      // npm prefixes and script banners are ignored.
    }
  }
  return {};
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function taskOutput(payload: Record<string, unknown>): Record<string, unknown> {
  return asRecord(asRecord(payload.result).task_output);
}

function runInstruction(args: AcceptanceArgs, name: string, instruction: string): StepResult {
  const command = [
    "dist-js/scripts/openclaw_agent.js",
    "--hardware",
    args.hardware,
    "--host",
    args.host,
    "--user",
    args.user,
    "--instruction",
    instruction,
  ];
  const completed = spawnSync(process.execPath, command, {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 90000,
  });
  const payload = lastJsonLine(completed.stdout ?? "");
  const output = taskOutput(payload);
  const ok = completed.status === 0 && payload.ok === true && asRecord(payload.result).ok === true;
  return {
    name,
    instruction,
    ok,
    action: output.action,
    detail: {
      hardware: payload.hardware,
      temperature_c: output.temperature_c ?? asRecord(output.sensor).temperature_c,
      humidity_rh: output.humidity_rh ?? asRecord(output.sensor).humidity_rh,
      light: output.light ?? asRecord(output.light_result).light,
      mode: output.mode ?? asRecord(output.light_result).mode,
      alarm: output.alarm,
      sound_track: output.sound_track,
      frame_count: Array.isArray(output.frames) ? output.frames.length : undefined,
      response_count: Array.isArray(output.responses) ? output.responses.length : undefined,
      port: output.port ?? output.sensor_port ?? output.light_port,
    },
    error: ok ? undefined : String(completed.stderr || asRecord(payload.result).stderr || payload.error || "unknown failure").trim(),
  };
}

function main(): number {
  const args = parseArgs(process.argv.slice(2));
  const steps: Array<[string, string]> = [
    ["read_sensor", "读取当前温湿度"],
    ["red_light", "三色灯变红"],
    ["yellow_light", "三色灯变黄"],
    ["green_blink", "绿色闪烁 2 次"],
    ["light_off", "关闭三色灯"],
    ["threshold_link", "温度超过 100 度时三色灯变红并报警，否则变绿"],
  ];
  if (args.includeAlarm) {
    steps.splice(4, 0, ["sound_alarm", `请你让第${args.alarmTrack}首警报声响${args.alarmSeconds}s`]);
  }

  const results = steps.map(([name, instruction]) => runInstruction(args, name, instruction));
  const ok = results.every((result) => result.ok);
  console.log(
    JSON.stringify(
      {
        ok,
        hardware: args.hardware,
        host: args.host,
        checked_tools: results.length,
        passed_tools: results.filter((result) => result.ok).length,
        results,
      },
      null,
      2,
    ),
  );
  return ok ? 0 : 1;
}

if (require.main === module) {
  process.exitCode = main();
}
