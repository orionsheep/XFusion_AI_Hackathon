import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { runTask } from "./run_agent_task";
import { withHardwareLockSync } from "./hardware_lock";

type HardwareMode = "auto" | "remote" | "local" | "sim";
type Intent = "read" | "light" | "alarm" | "link" | "status" | "resource";
type Color = "red" | "yellow" | "green" | "off";
type LightMode = "steady" | "blink" | "flash";

interface AgentArgs {
  instruction: string;
  hardware: HardwareMode;
  host: string;
  user: string;
  sensorPort: string;
  lightPort: string;
  localPort: string;
  baud: number;
  sensorAddr: string;
  lightAddr: string;
  log: string;
}

interface RoutedTask {
  intent: Intent;
  command: string[];
  hardware: HardwareMode;
  summary: string;
}

interface CodegenCliResult {
  ok?: boolean;
  error?: string;
  intent?: string;
  model?: string;
  repairs?: number;
  build?: unknown;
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
const DEFAULT_LOG = path.join(ROOT, "logs", "dialogue.jsonl");

function parseArgs(argv: string[]): AgentArgs {
  const args: AgentArgs = {
    instruction: "",
    hardware: "auto",
    host: "192.168.1.101",
    user: "root",
    sensorPort: "/dev/ttyUSB1",
    lightPort: "/dev/ttyUSB0",
    localPort: "AUTO",
    baud: 9600,
    sensorAddr: "AUTO",
    lightAddr: "0x01",
    log: DEFAULT_LOG,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = argv[index + 1];
    if (token === "--instruction") {
      args.instruction = next ?? "";
      index += 1;
    } else if (token === "--hardware") {
      args.hardware = parseHardwareMode(next ?? args.hardware);
      index += 1;
    } else if (token === "--host") {
      args.host = next ?? args.host;
      index += 1;
    } else if (token === "--user") {
      args.user = next ?? args.user;
      index += 1;
    } else if (token === "--sensor-port") {
      args.sensorPort = next ?? args.sensorPort;
      index += 1;
    } else if (token === "--light-port") {
      args.lightPort = next ?? args.lightPort;
      index += 1;
    } else if (token === "--port") {
      args.localPort = next ?? args.localPort;
      index += 1;
    } else if (token === "--baud") {
      args.baud = Number(next ?? args.baud);
      index += 1;
    } else if (token === "--sensor-addr") {
      args.sensorAddr = next ?? args.sensorAddr;
      index += 1;
    } else if (token === "--light-addr") {
      args.lightAddr = next ?? args.lightAddr;
      index += 1;
    } else if (token === "--log") {
      args.log = path.resolve(next ?? args.log);
      index += 1;
    }
  }

  if (!args.instruction.trim()) {
    throw new Error('usage: openclaw_agent --instruction "读取当前温湿度" [--hardware auto|remote|local|sim]');
  }
  return args;
}

function parseHardwareMode(value: string): HardwareMode {
  if (value === "auto" || value === "remote" || value === "local" || value === "sim") {
    return value;
  }
  throw new Error(`unsupported hardware mode: ${value}`);
}

function sshAvailable(user: string, host: string): boolean {
  const completed = spawnSync("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=3", `${user}@${host}`, "true"], {
    cwd: ROOT,
    stdio: "ignore",
  });
  return completed.status === 0;
}

function resolveHardware(args: AgentArgs): HardwareMode {
  if (args.hardware !== "auto") {
    return args.hardware;
  }
  return sshAvailable(args.user, args.host) ? "remote" : "sim";
}

function detectIntent(instruction: string): Intent {
  if (/状态|自检|诊断|doctor|status/i.test(instruction)) {
    return "status";
  }
  if (/接线图|JHB100|中原一号|手册|说明书|三色灯说明|温湿度说明|SSCOM|MobaXterm|附件|资料/i.test(instruction)) {
    return "resource";
  }
  if (/超过|低于|大于|小于|阈值|联动|否则|如果/.test(instruction)) {
    return "link";
  }
  if (/警报|报警|声光|响|蜂鸣|蜂鸣器|sound|buzzer|alarm/i.test(instruction)) {
    return "alarm";
  }
  if (/红灯|绿灯|黄灯|三色灯|闪|警报|报警|声光|响|蜂鸣|关灯|关闭|熄灭|red|green|yellow|off|alarm/i.test(instruction)) {
    return "light";
  }
  if (/温湿度|温度|湿度|多少度|传感器|读取|读/.test(instruction)) {
    return "read";
  }
  return "read";
}

function detectColor(instruction: string, fallback: Color): Color {
  const matches: Array<{ color: Color; index: number }> = [
    { color: "off" as Color, index: instruction.search(/关灯|关闭|熄灭|off/i) },
    { color: "red" as Color, index: instruction.search(/红|red/i) },
    { color: "yellow" as Color, index: instruction.search(/黄|yellow/i) },
    { color: "green" as Color, index: instruction.search(/绿|green/i) },
  ].filter((match) => match.index >= 0);
  matches.sort((left, right) => left.index - right.index);
  return matches[0]?.color ?? fallback;
}

function detectMode(instruction: string): LightMode {
  if (/爆闪|声光|alarm|flash/i.test(instruction)) {
    return "flash";
  }
  if (/闪烁|闪|blink/i.test(instruction)) {
    return "blink";
  }
  return "steady";
}

function detectCount(instruction: string, fallback: number): number {
  const match = instruction.match(/(\d+)\s*(次|遍|times?)/i);
  if (!match) {
    return fallback;
  }
  return Math.max(1, Number(match[1]));
}

function detectDurationSeconds(instruction: string): number | null {
  const match = instruction.match(/(\d+(?:\.\d+)?)\s*(秒|s|sec|second)/i);
  return match ? Math.max(0.5, Number(match[1])) : null;
}

function chineseDigit(value: string): number | null {
  const digits = new Map<string, number>([
    ["一", 1],
    ["二", 2],
    ["两", 2],
    ["三", 3],
    ["四", 4],
    ["五", 5],
    ["六", 6],
    ["七", 7],
    ["八", 8],
    ["九", 9],
  ]);
  return digits.get(value) ?? null;
}

function detectSoundTrack(instruction: string): number | null {
  const explicit =
    instruction.match(/第\s*(\d+)\s*(?:首|曲|个|段|条|track)/i) ??
    instruction.match(/(?:播放|警报声|报警声|蜂鸣器|蜂鸣|声音|sound|buzzer|track)\D{0,8}(\d+)\s*(?:首|曲|个|段|条|号)?/i);
  if (explicit) {
    return Math.max(1, Math.min(255, Number(explicit[1])));
  }
  const chinese = instruction.match(/第\s*([一二两三四五六七八九])\s*(?:首|曲|个|段|条)/);
  if (chinese) {
    return chineseDigit(chinese[1]);
  }
  return null;
}

function isAlarmInstruction(instruction: string): boolean {
  return /警报|报警|蜂鸣|蜂鸣器|声响|声音|响|sound|buzzer|alarm/i.test(instruction);
}

function isSoundOnlyAlarmInstruction(instruction: string): boolean {
  return (
    isAlarmInstruction(instruction) &&
    /声音|声响|蜂鸣|蜂鸣器|警报声|报警声|响|sound|buzzer/i.test(instruction) &&
    !/三色灯|红灯|绿灯|黄灯|灯|红|绿|黄|声光|red|green|yellow|light/i.test(instruction)
  );
}

function detectThreshold(instruction: string, fallback: number): number {
  const match = instruction.match(/(-?\d+(?:\.\d+)?)\s*(?:°?\s*C|℃|度)?/i);
  return match ? Number(match[1]) : fallback;
}

function commandPrefix(hardware: HardwareMode, args: AgentArgs): string[] {
  if (hardware === "remote") {
    return ["node", "dist-js/scripts/run_remote_agent_task.js", "--host", args.host, "--user", args.user, "--"];
  }
  return ["node", "dist-js/generated/current_task.js"];
}

function buildReadArgs(hardware: HardwareMode, args: AgentArgs): string[] {
  const port = hardware === "remote" ? args.sensorPort : hardware === "sim" ? "SIM" : args.localPort;
  return ["read", "--port", port, "--baud", String(args.baud), "--sensor-addr", hardware === "sim" ? "0x01" : args.sensorAddr];
}

function buildLightArgs(hardware: HardwareMode, args: AgentArgs, instruction: string): string[] {
  const port = hardware === "remote" ? args.lightPort : hardware === "sim" ? "SIM" : args.localPort;
  const alarm = isAlarmInstruction(instruction);
  const soundOnly = isSoundOnlyAlarmInstruction(instruction);
  const color = soundOnly ? "off" : detectColor(instruction, "red");
  const mode = color === "off" || soundOnly ? "steady" : alarm ? "flash" : detectMode(instruction);
  const durationSec = alarm ? (detectDurationSeconds(instruction) ?? 1) : null;
  const count = detectCount(instruction, alarm ? 1 : 5);
  const lightAddr = hardware === "remote" ? args.lightAddr : "0xFF";
  const command = [
    "light",
    "--port",
    port,
    "--baud",
    String(args.baud),
    "--color",
    color,
    "--mode",
    mode,
    "--count",
    String(count),
    "--light-addr",
    lightAddr,
  ];
  if (durationSec !== null) {
    command.push("--interval", "0.5", "--sound", "true", "--duration-sec", String(durationSec));
    if (soundOnly) {
      command.push("--sound-only", "true");
    }
    const soundTrack = detectSoundTrack(instruction);
    if (soundTrack !== null) {
      command.push("--sound-track", String(soundTrack));
    }
  }
  return command;
}

function buildLinkArgs(hardware: HardwareMode, args: AgentArgs, instruction: string): string[] {
  const sensorPort = hardware === "remote" ? args.sensorPort : hardware === "sim" ? "SIM" : args.localPort;
  const lightPort = hardware === "remote" ? args.lightPort : hardware === "sim" ? "SIM" : args.localPort;
  const trueBranchText = instruction.split(/否则|不然|else/i)[0] ?? instruction;
  const above = detectColor(trueBranchText, "red");
  const elseColor = /否则.*黄/.test(instruction) ? "yellow" : /否则.*红/.test(instruction) ? "red" : "green";
  const threshold = detectThreshold(instruction, 25);
  return [
    "link",
    "--sensor-port",
    sensorPort,
    "--light-port",
    lightPort,
    "--baud",
    String(args.baud),
    "--sensor-addr",
    hardware === "sim" ? "0x01" : args.sensorAddr,
    "--light-addr",
    hardware === "remote" ? args.lightAddr : "0xFF",
    "--threshold",
    String(threshold),
    "--above",
    above === "off" ? "red" : above,
    "--else",
    elseColor,
    "--alarm",
    "true",
    "--once",
  ];
}

function buildStatusCommand(hardware: HardwareMode, args: AgentArgs): string[] {
  if (hardware === "remote") {
    return ["npm", "run", "board", "--", "--host", args.host, "--user", args.user];
  }
  return ["npm", "test"];
}

function buildResourceCommand(args: AgentArgs): string[] {
  return ["node", "dist-js/scripts/openclaw_tools.js", "lookup", "--query", args.instruction];
}

function shouldGenerateCode(intent: Intent, hardware: HardwareMode): boolean {
  if (process.env.OPENCLAW_DISABLE_CODEGEN === "1") {
    return false;
  }
  if (hardware === "sim" && process.env.OPENCLAW_CODEGEN_FOR_SIM !== "1") {
    return false;
  }
  return intent === "read" || intent === "light" || intent === "alarm" || intent === "link";
}

function runCodegen(args: AgentArgs, hardware: HardwareMode): CodegenCliResult {
  const completed = spawnSync(
    process.execPath,
    [
      "dist-js/scripts/codegen_agent.js",
      "--instruction",
      args.instruction,
      "--hardware",
      hardware,
      "--log",
      args.log,
      "--reuse-existing",
    ],
    {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 90000,
    },
  );
  const lines = (completed.stdout ?? "")
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  let payload: CodegenCliResult = {};
  try {
    payload = JSON.parse(lines.at(-1) ?? "{}") as CodegenCliResult;
  } catch {
    payload = { ok: false, error: completed.stdout || "codegen returned non-JSON output" };
  }
  if (completed.status !== 0 && payload.ok !== true) {
    return {
      ...payload,
      ok: false,
      error: payload.error ?? completed.stderr ?? `codegen exited with ${completed.status}`,
    };
  }
  return payload;
}

function codegenError(codegen: CodegenCliResult | { ok: boolean; skipped: boolean }): string {
  return "error" in codegen && typeof codegen.error === "string" ? codegen.error : "LLM codegen failed";
}

export function routeInstruction(args: AgentArgs): RoutedTask {
  const hardware = resolveHardware(args);
  const intent = detectIntent(args.instruction);
  if (intent === "status") {
    return { intent, hardware, command: buildStatusCommand(hardware, args), summary: `status check on ${hardware}` };
  }
  if (intent === "resource") {
    return { intent, hardware, command: buildResourceCommand(args), summary: "OpenClaw resource/tool lookup" };
  }

  const prefix = commandPrefix(hardware, args);
  const taskArgs =
    intent === "read"
      ? buildReadArgs(hardware, args)
      : intent === "light" || intent === "alarm"
        ? buildLightArgs(hardware, args, args.instruction)
        : buildLinkArgs(hardware, args, args.instruction);
  return {
    intent,
    hardware,
    command: [...prefix, ...taskArgs],
    summary: `${intent} task on ${hardware}`,
  };
}

function loadManifest(): unknown {
  const manifest = path.join(ROOT, "openclaw", "agent.manifest.json");
  if (!existsSync(manifest)) {
    return undefined;
  }
  return JSON.parse(readFileSync(manifest, "utf8"));
}

function runRoutedTask(args: AgentArgs): Record<string, unknown> {
  return withHardwareLockSync(
    {
      label: `openclaw_agent:${args.instruction.slice(0, 36)}`,
      root: ROOT,
      onEvent: (event) => {
        const payload = { time: new Date().toISOString(), instruction: args.instruction, stage: event.stage, payload: event.payload };
        appendFileSync(args.log, `${JSON.stringify(payload)}\n`, "utf8");
      },
    },
    () => {
      const routed = routeInstruction(args);
      const codegen = shouldGenerateCode(routed.intent, routed.hardware) ? runCodegen(args, routed.hardware) : { ok: true, skipped: true };
      if (codegen.ok !== true) {
        return {
          ok: false,
          stage: "openclaw_agent_result",
          instruction: args.instruction,
          intent: routed.intent,
          hardware: routed.hardware,
          command: routed.command,
          codegen,
          result: {
            ok: false,
            stage: "codegen_failed",
            task_output: {
              ok: false,
              action: "codegen",
              error: codegenError(codegen),
            },
            stderr: codegenError(codegen),
            log: args.log,
          },
          manifest: loadManifest(),
        };
      }
      const result = runTask(args.instruction, routed.command, args.log);
      return {
        ok: result.ok === true,
        stage: "openclaw_agent_result",
        instruction: args.instruction,
        intent: routed.intent,
        hardware: routed.hardware,
        command: routed.command,
        codegen,
        result,
        manifest: loadManifest(),
      };
    },
  );
}

function main(): number {
  try {
    const args = parseArgs(process.argv.slice(2));
    mkdirSync(path.dirname(args.log), { recursive: true });
    const payload = runRoutedTask(args);
    console.log(JSON.stringify(payload));
    return payload.ok === true ? 0 : 1;
  } catch (error) {
    console.log(JSON.stringify({ ok: false, stage: "openclaw_agent_error", error: error instanceof Error ? error.message : String(error) }));
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main();
}
