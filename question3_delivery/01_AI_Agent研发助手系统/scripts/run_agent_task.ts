import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { withHardwareLockSync } from "./hardware_lock";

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
const BUILD_COMMAND =
  process.platform === "win32"
    ? { command: process.env.ComSpec ?? "cmd.exe", args: ["/d", "/s", "/c", "npm run build --silent"] }
    : { command: "npm", args: ["run", "build", "--silent"] };

interface RunnerArgs {
  instruction: string;
  log: string;
  command: string[];
}

function now(): string {
  return new Date().toISOString();
}

function appendEvent(logPath: string, instruction: string, stage: string, payload: Record<string, unknown>): void {
  mkdirSync(path.dirname(logPath), { recursive: true });
  appendFileSync(logPath, `${JSON.stringify({ time: now(), instruction, stage, payload })}\n`, "utf8");
}

function parseStdout(stdout: string): Record<string, unknown> {
  const lines = stdout
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return {};
  }
  try {
    return JSON.parse(lines[lines.length - 1]) as Record<string, unknown>;
  } catch {
    return { raw_stdout: stdout.trim() };
  }
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function executeCommand(command: string[]): {
  completedStatus: number | null;
  stdout: string;
  stderr: string;
  taskOutput: Record<string, unknown>;
} {
  const completed = spawnSync(command[0], command.slice(1), { cwd: ROOT, encoding: "utf8" });
  const stdout = completed.stdout ?? "";
  return {
    completedStatus: completed.status,
    stdout,
    stderr: (completed.stderr ?? completed.error?.message ?? "").trim(),
    taskOutput: parseStdout(stdout),
  };
}

function isRecoverableExecutionFailure(result: {
  completedStatus: number | null;
  stderr: string;
  taskOutput: Record<string, unknown>;
}): { recoverable: boolean; reason: string; suggestion: string } {
  const text = `${result.stderr}\n${JSON.stringify(result.taskOutput)}`;
  if (/Resource temporarily unavailable|EAGAIN|EBUSY|busy|占用/i.test(text)) {
    return {
      recoverable: true,
      reason: "serial_resource_busy",
      suggestion: "串口临时被占用，等待后自动重试一次。",
    };
  }
  if (/CRC mismatch|CRC 错误|crc/i.test(text)) {
    return {
      recoverable: true,
      reason: "crc_mismatch",
      suggestion: "检测到 CRC 异常，可能是总线瞬态干扰或并发残留数据，等待后自动重试一次。",
    };
  }
  if (/no sensor response|timeout|timed out|超时|无响应/i.test(text)) {
    return {
      recoverable: true,
      reason: "serial_no_response",
      suggestion: "设备无响应，自动重试一次；若仍失败请检查供电、A/B 线序和端口。",
    };
  }
  if (/ssh exited|Connection reset|Connection refused|No route to host|Permission denied|ssh/i.test(text)) {
    return {
      recoverable: true,
      reason: "ssh_transient_failure",
      suggestion: "JHB100 SSH 执行失败，自动重试一次；若仍失败请检查网络和免密登录。",
    };
  }
  return {
    recoverable: false,
    reason: "not_recoverable",
    suggestion: "该错误不属于自动恢复范围。",
  };
}

function parseArgs(argv: string[]): RunnerArgs {
  const separator = argv.indexOf("--");
  const ownArgs = separator >= 0 ? argv.slice(0, separator) : argv;
  const command = separator >= 0 ? argv.slice(separator + 1) : [];
  let instruction = "";
  let log = DEFAULT_LOG;

  for (let index = 0; index < ownArgs.length; index += 1) {
    const token = ownArgs[index];
    if (token === "--instruction") {
      instruction = ownArgs[index + 1] ?? "";
      index += 1;
    } else if (token === "--log") {
      log = path.resolve(ownArgs[index + 1] ?? DEFAULT_LOG);
      index += 1;
    }
  }

  if (!instruction || command.length === 0) {
    throw new Error("usage: run_agent_task --instruction <text> [--log path] -- <command...>");
  }
  return { instruction, log, command };
}

function runTaskUnlocked(instruction: string, command: string[], logPath = DEFAULT_LOG): Record<string, unknown> {
  const started = performance.now();
  appendEvent(logPath, instruction, "instruction_received", { text: instruction });
  appendEvent(logPath, instruction, "ai_analysis", {
    plan: "compile generated TypeScript, execute it, parse JSON result, and preserve stderr for autonomous repair",
  });

  appendEvent(logPath, instruction, "compile_start", { command: [BUILD_COMMAND.command, ...BUILD_COMMAND.args] });
  const build = spawnSync(BUILD_COMMAND.command, BUILD_COMMAND.args, {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (build.status !== 0) {
    const result = {
      ok: false,
      stage: "compile_failed",
      returncode: build.status,
      stdout: (build.stdout ?? "").trim(),
      stderr: (build.stderr ?? build.error?.message ?? "").trim(),
      log: logPath,
    };
    appendEvent(logPath, instruction, "compile_failed", result);
    return result;
  }
  appendEvent(logPath, instruction, "compile_ok", { stdout: build.stdout.trim() });

  appendEvent(logPath, instruction, "execution_start", { command });
  const first = executeCommand(command);
  const result = {
    ok: first.completedStatus === 0 && first.taskOutput.ok === true,
    stage: "execution_result",
    returncode: first.completedStatus,
    elapsed_sec: Math.round((performance.now() - started) / 10) / 100,
    task_output: first.taskOutput,
    stderr: first.stderr,
    log: logPath,
  };

  if (!result.ok) {
    const recovery = isRecoverableExecutionFailure(first);
    if (recovery.recoverable) {
      appendEvent(logPath, instruction, "recovery_start", {
        reason: recovery.reason,
        suggestion: recovery.suggestion,
        first_result: result,
      });
      sleepSync(500);
      const retry = executeCommand(command);
      const retryResult = {
        ok: retry.completedStatus === 0 && retry.taskOutput.ok === true,
        stage: "execution_result",
        returncode: retry.completedStatus,
        elapsed_sec: Math.round((performance.now() - started) / 10) / 100,
        task_output: retry.taskOutput,
        stderr: retry.stderr,
        log: logPath,
        recovery: {
          attempted: true,
          reason: recovery.reason,
          suggestion: recovery.suggestion,
          first_returncode: result.returncode,
        },
      };
      appendEvent(logPath, instruction, "recovery_retry_result", retryResult);
      appendEvent(logPath, instruction, "execution_result", retryResult);
      return retryResult;
    }
  }

  appendEvent(logPath, instruction, "execution_result", result);
  return result;
}

export function runTask(instruction: string, command: string[], logPath = DEFAULT_LOG): Record<string, unknown> {
  return withHardwareLockSync(
    {
      label: `runner:${instruction.slice(0, 40)}`,
      root: ROOT,
      onEvent: (event) => appendEvent(logPath, instruction, event.stage, event.payload),
    },
    () => runTaskUnlocked(instruction, command, logPath),
  );
}

function main(): number {
  try {
    const args = parseArgs(process.argv.slice(2));
    const result = runTask(args.instruction, args.command, args.log);
    console.log(JSON.stringify(result));
    return result.ok ? 0 : 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(JSON.stringify({ ok: false, error: message }));
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main();
}
