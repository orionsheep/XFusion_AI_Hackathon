import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export interface HardwareLockEvent {
  stage: "hardware_lock_wait" | "hardware_lock_acquired" | "hardware_lock_released" | "hardware_lock_timeout";
  payload: Record<string, unknown>;
}

export interface HardwareLockOptions {
  label: string;
  root?: string;
  timeoutMs?: number;
  pollMs?: number;
  onEvent?: (event: HardwareLockEvent) => void;
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function lockDir(root?: string): string {
  return process.env.OPENCLAW_HARDWARE_LOCK_PATH
    ? path.resolve(process.env.OPENCLAW_HARDWARE_LOCK_PATH)
    : path.join(root ?? tmpdir(), ".openclaw-industrial-hardware.lock");
}

function readOwner(file: string): string {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

export function withHardwareLockSync<T>(options: HardwareLockOptions, fn: () => T): T {
  if (process.env.OPENCLAW_HARDWARE_LOCK_HELD === "1") {
    return fn();
  }

  const timeoutMs = options.timeoutMs ?? 120000;
  const pollMs = options.pollMs ?? 150;
  const dir = lockDir(options.root);
  const ownerFile = path.join(dir, "owner.json");
  const owner = {
    label: options.label,
    pid: process.pid,
    started_at: new Date().toISOString(),
  };
  const started = Date.now();
  let announcedWait = false;

  while (true) {
    try {
      mkdirSync(dir, { recursive: false });
      writeFileSync(ownerFile, JSON.stringify(owner, null, 2), "utf8");
      break;
    } catch {
      if (!announcedWait) {
        options.onEvent?.({
          stage: "hardware_lock_wait",
          payload: {
            label: options.label,
            lock: dir,
            owner: readOwner(ownerFile),
          },
        });
        announcedWait = true;
      }
      if (Date.now() - started > timeoutMs) {
        options.onEvent?.({
          stage: "hardware_lock_timeout",
          payload: {
            label: options.label,
            lock: dir,
            waited_ms: Date.now() - started,
            owner: readOwner(ownerFile),
          },
        });
        throw new Error(`hardware lock timeout after ${timeoutMs}ms; lock=${dir}`);
      }
      sleepSync(pollMs);
    }
  }

  const previous = process.env.OPENCLAW_HARDWARE_LOCK_HELD;
  process.env.OPENCLAW_HARDWARE_LOCK_HELD = "1";
  options.onEvent?.({
    stage: "hardware_lock_acquired",
    payload: {
      label: options.label,
      lock: dir,
      waited_ms: Date.now() - started,
    },
  });
  try {
    return fn();
  } finally {
    if (previous === undefined) {
      delete process.env.OPENCLAW_HARDWARE_LOCK_HELD;
    } else {
      process.env.OPENCLAW_HARDWARE_LOCK_HELD = previous;
    }
    rmSync(dir, { recursive: true, force: true });
    options.onEvent?.({
      stage: "hardware_lock_released",
      payload: {
        label: options.label,
        lock: dir,
      },
    });
  }
}

export function hardwareLockExists(root?: string): boolean {
  return existsSync(lockDir(root));
}
