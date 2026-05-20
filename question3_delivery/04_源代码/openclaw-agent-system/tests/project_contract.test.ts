import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";

import { generateTaskCode, validateGeneratedCode } from "../scripts/codegen_agent";
import { hardwareLockExists, withHardwareLockSync, type HardwareLockEvent } from "../scripts/hardware_lock";
import { extractChatContent, extractJsonObject, extractStreamChatContent, getLlmConfig, getVoiceConfig, planWithLlm } from "../scripts/llm_client";
import { routeInstruction } from "../scripts/openclaw_agent";
import { createOpenClawRequestHandler } from "../scripts/openclaw_server";

const ROOT = process.cwd();
type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}

function listen(server: ReturnType<typeof createServer>): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        throw new Error("mock server did not bind to a TCP port");
      }
      resolve(address.port);
    });
  });
}

function collectRequestBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function createTestWavBuffer(durationMs = 900): Buffer {
  const sampleRate = 16000;
  const channels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const sampleCount = Math.max(1, Math.floor((sampleRate * durationMs) / 1000));
  const dataSize = sampleCount * channels * bytesPerSample;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * channels * bytesPerSample, 28);
  buffer.writeUInt16LE(channels * bytesPerSample, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);
  for (let index = 0; index < sampleCount; index += 1) {
    const value = Math.round(Math.sin((2 * Math.PI * 440 * index) / sampleRate) * 12000);
    buffer.writeInt16LE(value, 44 + index * 2);
  }
  return buffer;
}

async function requestJson(port: number, pathname: string, init?: RequestInit): Promise<JsonRecord> {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, init);
  return (await response.json()) as JsonRecord;
}

function restoreEnv(snapshot: Record<string, string | undefined>): void {
  for (const [name, value] of Object.entries(snapshot)) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
}

function envSnapshot(names: string[]): Record<string, string | undefined> {
  return Object.fromEntries(names.map((name) => [name, process.env[name]]));
}

function clearEnv(names: string[]): void {
  for (const name of names) {
    delete process.env[name];
  }
}

const LLM_ENV_NAMES = [
  "OPENCLAW_ENV_FILE",
  "LLM_PROVIDER",
  "LLM_BASE_URL",
  "LLM_API_KEY",
  "LLM_MODEL",
  "LLM_FALLBACK_MODEL",
  "LLM_TIMEOUT_MS",
  "COMPETITION_BASE_URL",
  "COMPETITION_API_KEY",
  "COMPETITION_MODEL",
  "OPENAI_BASE_URL",
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
];

const VOICE_ENV_NAMES = [
  ...LLM_ENV_NAMES,
  "VOICE_PROVIDER",
  "VOICE_BASE_URL",
  "VOICE_API_KEY",
  "VOICE_MODEL",
  "VOICE_FALLBACK_MODEL",
  "VOICE_FALLBACK_MODELS",
  "VOICE_TIMEOUT_MS",
  "VOICE_LANGUAGE",
  "VOICE_PROMPT",
  "VOICE_RESPONSE_FORMAT",
  "VOICE_REUSE_LLM",
  "VOICE_TRANSCODE_WAV",
  "OPENCLAW_VOICE_REUSE_LLM",
  "OPENCLAW_VOICE_LOG",
  "OPENAI_VOICE_BASE_URL",
  "OPENAI_VOICE_API_KEY",
  "OPENAI_VOICE_MODEL",
];

function legalGeneratedTask(instruction: string, model = "test-model"): string {
  return `/**
 * GENERATED_BY_OPENCLAW_LLM: test-suite
 * ORIGINAL_INSTRUCTION: ${JSON.stringify(instruction)}
 * GENERATED_AT: "2026-05-19T00:00:00.000Z"
 * LLM_MODEL: ${JSON.stringify(model)}
 * TASK_INTENT: "read"
 */
export * from "../scripts/hardware_runtime";
import { run } from "../scripts/hardware_runtime";

async function main(): Promise<number> {
  const result = await run(process.argv.slice(2));
  console.log(JSON.stringify(result));
  return result.ok ? 0 : 2;
}

if (typeof module !== "undefined" && !module.parent) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.log(JSON.stringify({ ok: false, action: "fatal", error: String(error) }));
      process.exitCode = 2;
    });
}
`;
}

test("hardware config contains required protocol knowledge", () => {
  const config = JSON.parse(readFileSync(path.join(ROOT, "config", "hardware.json"), "utf8"));

  assert.equal(config.contest.language, "TypeScript");
  assert.equal(config.sensor.default_baud, 9600);
  assert.equal(config.sensor.serial.format, "8N1");
  assert.deepEqual(config.sensor.default_addresses, ["0x11", "0x01"]);
  assert.equal(config.sensor.registers.standard.temperature, "0x0001");
  assert.equal(config.sensor.registers.standard.humidity, "0x0002");
  assert.equal(config.tricolor_light.default_address, "0x01");
  assert.equal(config.tricolor_light.broadcast_address, "0xFF");
  assert.equal(config.tricolor_light.control_register, "0x00C2");
  assert.equal(config.tricolor_light.commands.red.steady, "0x0011");
  assert.equal(config.tricolor_light.commands.off, "0x0060");
  assert.equal(config.tricolor_light.sound_alarm.has_independent_buzzer, true);
  assert.equal(config.tricolor_light.sound_alarm.play_physical_track_command, "0x03");
  assert.equal(config.tricolor_light.sound_alarm.set_volume_command, "0x06");
  assert.equal(config.tricolor_light.sound_alarm.play_file_command, "0x0F");
  assert.equal(config.tricolor_light.sound_alarm.stop_command, "0x16");
});

test("OpenClaw skill points to the TypeScript generated control entry", () => {
  const text = readFileSync(path.join(ROOT, "skills", "industrial-control-board", "SKILL.md"), "utf8");

  assert.match(text, /name: industrial-control-board/);
  assert.match(text, /generated\/current_task\.ts/);
  assert.match(text, /npm run build/);
  assert.match(text, /npm run runner/);
});

test("OpenClaw manifest imports industrial tools and attachment resources", () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, "openclaw", "agent.manifest.json"), "utf8"));
  const tools = JSON.parse(readFileSync(path.join(ROOT, "openclaw", "tools.catalog.json"), "utf8"));
  const attachments = JSON.parse(readFileSync(path.join(ROOT, "openclaw", "resources", "attachment-index.json"), "utf8"));

  assert.equal(manifest.toolsCatalog, "openclaw/tools.catalog.json");
  assert.equal(manifest.resources.attachmentIndex, "openclaw/resources/attachment-index.json");
  assert.equal(manifest.tools.profile, "industrial-board-full");
  assert.ok(manifest.tools.allow.includes("read_temperature_humidity"));
  assert.ok(manifest.tools.allow.includes("temperature_condition_control"));
  assert.ok(manifest.tools.allow.includes("open_attachment_resource"));

  const allToolIds = tools.groups.flatMap((group: { tools: Array<{ id: string }> }) => group.tools.map((tool) => tool.id));
  assert.ok(allToolIds.includes("set_rgb_light"));
  assert.ok(allToolIds.includes("blink_rgb_light"));
  assert.ok(allToolIds.includes("hardware_knowledge_lookup"));
  assert.equal(attachments.total_files, attachments.files.length);
  assert.ok(attachments.total_files >= 50);
  assert.ok(attachments.groups.some((group: { id: string }) => group.id === "board_wiring_reference"));
});

test("OpenClaw resource lookup tool can find imported attachment groups", () => {
  const toolRunner = path.join(ROOT, "dist-js", "scripts", "openclaw_tools.js");
  const completed = spawnSync(process.execPath, [toolRunner, "lookup", "--query", "JHB100 接线图"], {
    cwd: ROOT,
    encoding: "utf8",
  });

  assert.equal(completed.status, 0, completed.stderr);
  const result = JSON.parse(completed.stdout);
  assert.equal(result.ok, true);
  assert.equal(result.action, "resource_lookup");
  assert.ok(result.matched_groups.some((group: { id: string }) => group.id === "board_wiring_reference"));
  assert.ok(result.matched_tools.some((tool: { id: string }) => tool.id === "hardware_knowledge_lookup"));
});

test("hardware lock is reentrant for nested critical sections", () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-lock-nested-"));
  const env = envSnapshot(["OPENCLAW_HARDWARE_LOCK_PATH", "OPENCLAW_HARDWARE_LOCK_HELD"]);
  const events: HardwareLockEvent["stage"][] = [];

  try {
    delete process.env.OPENCLAW_HARDWARE_LOCK_PATH;
    delete process.env.OPENCLAW_HARDWARE_LOCK_HELD;
    const result = withHardwareLockSync(
      {
        label: "outer-test",
        root: temp,
        timeoutMs: 500,
        pollMs: 5,
        onEvent: (event) => events.push(event.stage),
      },
      () => {
        assert.equal(hardwareLockExists(temp), true);
        assert.equal(process.env.OPENCLAW_HARDWARE_LOCK_HELD, "1");
        return withHardwareLockSync(
          {
            label: "inner-test",
            root: temp,
            timeoutMs: 500,
            pollMs: 5,
            onEvent: (event) => events.push(event.stage),
          },
          () => "nested-ok",
        );
      },
    );

    assert.equal(result, "nested-ok");
    assert.equal(hardwareLockExists(temp), false);
    assert.deepEqual(events, ["hardware_lock_acquired", "hardware_lock_released"]);
  } finally {
    restoreEnv(env);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("hardware lock reports wait and timeout while another owner holds it", () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-lock-wait-"));
  const env = envSnapshot(["OPENCLAW_HARDWARE_LOCK_PATH", "OPENCLAW_HARDWARE_LOCK_HELD"]);
  const lockDir = path.join(temp, ".openclaw-industrial-hardware.lock");
  const events: HardwareLockEvent["stage"][] = [];

  try {
    delete process.env.OPENCLAW_HARDWARE_LOCK_PATH;
    delete process.env.OPENCLAW_HARDWARE_LOCK_HELD;
    mkdirSync(lockDir);
    writeFileSync(path.join(lockDir, "owner.json"), JSON.stringify({ label: "existing-owner", pid: 12345 }), "utf8");

    assert.throws(
      () =>
        withHardwareLockSync(
          {
            label: "waiter-test",
            root: temp,
            timeoutMs: 30,
            pollMs: 5,
            onEvent: (event) => events.push(event.stage),
          },
          () => "should-not-run",
        ),
      /hardware lock timeout/,
    );
    assert.deepEqual(events, ["hardware_lock_wait", "hardware_lock_timeout"]);
  } finally {
    restoreEnv(env);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("LLM config reports missing OpenAI-compatible settings clearly", () => {
  const config = getLlmConfig({});

  assert.equal(config.configured, false);
  assert.deepEqual(config.missing, ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"]);
});

test("LLM config accepts competition and OpenAI-compatible env aliases", () => {
  const competition = getLlmConfig({
    COMPETITION_BASE_URL: "https://competition.example/v1",
    COMPETITION_API_KEY: "competition-key",
    COMPETITION_MODEL: "kimi-k2.6",
  });
  const openaiCompatible = getLlmConfig({
    OPENAI_BASE_URL: "https://openai-compatible.example/v1",
    OPENAI_API_KEY: "openai-key",
    OPENAI_MODEL: "gpt-5.5",
  });

  assert.equal(competition.configured, true);
  assert.equal(competition.baseUrl, "https://competition.example/v1");
  assert.equal(competition.apiKey, "competition-key");
  assert.equal(competition.model, "kimi-k2.6");
  assert.equal(openaiCompatible.configured, true);
  assert.equal(openaiCompatible.model, "gpt-5.5");
});

test("voice config accepts SiliconFlow aliases without reusing the LLM gateway", () => {
  const config = getVoiceConfig({
    LLM_PROVIDER: "openai_compatible",
    LLM_BASE_URL: "http://127.0.0.1:50123/v1",
    LLM_API_KEY: "llm-key",
    LLM_MODEL: "llm-model",
    SILICONFLOW_API_KEY: "siliconflow-key",
  });

  assert.equal(config.configured, true);
  assert.equal(config.provider, "openai_compatible");
  assert.equal(config.baseUrl, "https://api.siliconflow.cn/v1");
  assert.equal(config.apiKey, "siliconflow-key");
  assert.equal(config.model, "FunAudioLLM/SenseVoiceSmall");
  assert.deepEqual(config.fallbackModels, ["TeleAI/TeleSpeechASR"]);
  assert.equal(config.reuseLlm, false);
});

test("voice config reuses the LLM gateway only when explicitly enabled", () => {
  const baseEnv = {
    LLM_PROVIDER: "openai_compatible",
    LLM_BASE_URL: "http://127.0.0.1:50123/v1",
    LLM_API_KEY: "llm-key",
    LLM_MODEL: "llm-model",
  };

  const isolated = getVoiceConfig(baseEnv);
  assert.equal(isolated.configured, false);
  assert.deepEqual(isolated.missing, ["VOICE_BASE_URL", "VOICE_API_KEY"]);

  const reused = getVoiceConfig({ ...baseEnv, VOICE_REUSE_LLM: "1" });
  assert.equal(reused.configured, true);
  assert.equal(reused.reuseLlm, true);
  assert.equal(reused.baseUrl, "http://127.0.0.1:50123/v1");
  assert.equal(reused.apiKey, "llm-key");
});

test("codegen validation accepts whitelist runtime delegation", () => {
  const instruction = "读取当前温湿度";

  assert.doesNotThrow(() => validateGeneratedCode(legalGeneratedTask(instruction), instruction));
});

test("codegen validation rejects dangerous imports and APIs", () => {
  const instruction = "读取当前温湿度";
  const safeCode = legalGeneratedTask(instruction);
  const dangerousSnippets = new Map<string, string>([
    ["node fs import", '\nimport { readFileSync } from "node:fs";\n'],
    ["child_process import", '\nimport { spawnSync } from "child_process";\n'],
    ["require call", '\nconst cp = require("node:child_process");\n'],
    ["fetch call", '\nvoid fetch("https://example.invalid");\n'],
  ]);

  for (const [name, snippet] of dangerousSnippets) {
    assert.throws(
      () => validateGeneratedCode(`${safeCode}\n${snippet}`, instruction),
      /violates whitelist|disallowed import/,
      `${name} should be rejected`,
    );
  }
});

test("LLM codegen mock writes current_task.ts with metadata and original instruction", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-codegen-"));
  const out = path.join(temp, "current_task.ts");
  const log = path.join(temp, "dialogue.jsonl");
  const instruction = "读取当前温湿度并保持白名单入口";
  const env = envSnapshot(LLM_ENV_NAMES);
  let requestBody = "";
  const mockLlm = createServer(async (req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/chat/completions");
    requestBody = await collectRequestBody(req);
    const payload = JSON.parse(requestBody) as { messages?: Array<{ content?: string }> };
    assert.match(String(payload.messages?.[1]?.content ?? ""), new RegExp(instruction));
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: legalGeneratedTask(instruction, "mock-codegen-model") } }] }));
  });

  try {
    const port = await listen(mockLlm);
    clearEnv(LLM_ENV_NAMES);
    process.env.OPENCLAW_ENV_FILE = path.join(temp, "missing.env");
    process.env.LLM_PROVIDER = "openai_compatible";
    process.env.LLM_BASE_URL = `http://127.0.0.1:${port}`;
    process.env.LLM_API_KEY = "test-key";
    process.env.LLM_MODEL = "mock-codegen-model";
    process.env.LLM_TIMEOUT_MS = "5000";

    const result = await generateTaskCode({
      instruction,
      hardware: "sim",
      out,
      log,
      maxRepairs: 0,
      skipBuild: true,
    });

    assert.equal(result.ok, true, result.error);
    assert.equal(result.out, out);
    assert.equal(result.repairs, 0);
    assert.match(requestBody, /GENERATED_BY_OPENCLAW_LLM/);
    const generated = readFileSync(out, "utf8");
    assert.match(generated, /GENERATED_BY_OPENCLAW_LLM/);
    assert.match(generated, /ORIGINAL_INSTRUCTION/);
    assert.ok(generated.includes(instruction));
    assert.match(generated, /import \{ run \} from "\.\.\/scripts\/hardware_runtime"/);
  } finally {
    mockLlm.close();
    restoreEnv(env);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("LLM planner parses OpenAI-compatible JSON tool plan", async () => {
  const server = createServer((req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/chat/completions");
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                intent: "read",
                tool_name: "read_temperature_humidity",
                tool_args: { hardware: "sim" },
                natural_language_intent: "读取当前温湿度",
                plan: ["调用温湿度读取工具", "返回真实工具结果"],
                requires_tool: true,
              }),
            },
          },
        ],
      }),
    );
  });
  const port = await listen(server);
  try {
    const result = await planWithLlm({
      root: ROOT,
      instruction: "读取当前温湿度",
      hardware: "sim",
      config: getLlmConfig({
        LLM_PROVIDER: "openai_compatible",
        LLM_BASE_URL: `http://127.0.0.1:${port}`,
        LLM_API_KEY: "test-key",
        LLM_MODEL: "test-model",
      }),
    });

    assert.equal(result.ok, true, result.error);
    assert.equal(result.value?.tool_name, "read_temperature_humidity");
    assert.equal(result.value?.intent, "read");
  } finally {
    server.close();
  }
});

test("/api/voice/transcribe transcodes audio to WAV before proxying to ASR", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-voice-"));
  const env = envSnapshot(VOICE_ENV_NAMES);
  let upstreamBody = "";
  let upstreamAuth = "";
  const mockVoice = createServer(async (req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/audio/transcriptions");
    upstreamAuth = String(req.headers.authorization ?? "");
    upstreamBody = await collectRequestBody(req);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ text: "打开红灯" }));
  });
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    const mockPort = await listen(mockVoice);
    clearEnv(VOICE_ENV_NAMES);
    process.env.OPENCLAW_ENV_FILE = path.join(temp, "missing.env");
    process.env.VOICE_BASE_URL = `http://127.0.0.1:${mockPort}`;
    process.env.VOICE_API_KEY = "voice-key";
    process.env.VOICE_MODEL = "whisper-test";
    process.env.VOICE_TIMEOUT_MS = "5000";
    process.env.OPENCLAW_VOICE_LOG = path.join(temp, "voice_transcribe.jsonl");

    const appPort = await listen(app);
    const voice = await requestJson(appPort, "/api/voice/transcribe?filename=sample.webm", {
      method: "POST",
      headers: { "content-type": "audio/wav" },
      body: createTestWavBuffer() as unknown as BodyInit,
    });

    assert.equal(voice.ok, true, JSON.stringify(voice));
    assert.equal(voice.transcript, "打开红灯");
    assert.equal(voice.model, "whisper-test");
    assert.equal(upstreamAuth, "Bearer voice-key");
    assert.match(upstreamBody, /name="model"/);
    assert.match(upstreamBody, /whisper-test/);
    assert.match(upstreamBody, /filename="voice\.wav"/);
    assert.match(upstreamBody, /Content-Type: audio\/wav/);
    const voiceLog = JSON.parse(readFileSync(process.env.OPENCLAW_VOICE_LOG ?? "", "utf8").trim()) as JsonRecord;
    assert.equal(voiceLog.status, "success");
    assert.equal(voiceLog.input_filename, "sample.webm");
    assert.equal(voiceLog.prepared_filename, "voice.wav");
    assert.equal(voiceLog.prepared_mime_type, "audio/wav");
    assert.equal(voiceLog.transcode_wav, true);
  } finally {
    app.close();
    mockVoice.close();
    restoreEnv(env);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("/api/voice/transcribe can bypass WAV transcoding for compatible ASR gateways", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-voice-raw-"));
  const env = envSnapshot(VOICE_ENV_NAMES);
  let upstreamBody = "";
  const mockVoice = createServer(async (req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/audio/transcriptions");
    upstreamBody = await collectRequestBody(req);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ text: "打开红灯" }));
  });
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    const mockPort = await listen(mockVoice);
    clearEnv(VOICE_ENV_NAMES);
    process.env.OPENCLAW_ENV_FILE = path.join(temp, "missing.env");
    process.env.VOICE_BASE_URL = `http://127.0.0.1:${mockPort}`;
    process.env.VOICE_API_KEY = "voice-key";
    process.env.VOICE_MODEL = "whisper-test";
    process.env.VOICE_TRANSCODE_WAV = "0";
    process.env.OPENCLAW_VOICE_LOG = path.join(temp, "voice_transcribe.jsonl");

    const appPort = await listen(app);
    const voice = await requestJson(appPort, "/api/voice/transcribe?filename=sample.webm", {
      method: "POST",
      headers: { "content-type": "audio/webm" },
      body: Buffer.from("fake-audio") as unknown as BodyInit,
    });

    assert.equal(voice.ok, true, JSON.stringify(voice));
    assert.equal(voice.transcript, "打开红灯");
    assert.match(upstreamBody, /filename="sample\.webm"/);
    assert.match(upstreamBody, /Content-Type: audio\/webm/);
    const voiceLog = JSON.parse(readFileSync(process.env.OPENCLAW_VOICE_LOG ?? "", "utf8").trim()) as JsonRecord;
    assert.equal(voiceLog.transcode_wav, false);
    assert.equal(voiceLog.prepared_filename, "sample.webm");
  } finally {
    app.close();
    mockVoice.close();
    restoreEnv(env);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("/api/voice/transcribe retries a fallback ASR model when the first response is blank", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-voice-fallback-"));
  const env = envSnapshot(VOICE_ENV_NAMES);
  const seenModels: string[] = [];
  const mockVoice = createServer(async (req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/audio/transcriptions");
    const body = await collectRequestBody(req);
    const model = body.includes("primary-asr") ? "primary-asr" : body.includes("backup-asr") ? "backup-asr" : "unknown";
    seenModels.push(model);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(seenModels.length === 1 ? { text: "" } : { data: { text: "打开红灯" } }));
  });
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    const mockPort = await listen(mockVoice);
    clearEnv(VOICE_ENV_NAMES);
    process.env.OPENCLAW_ENV_FILE = path.join(temp, "missing.env");
    process.env.VOICE_BASE_URL = `http://127.0.0.1:${mockPort}`;
    process.env.VOICE_API_KEY = "voice-key";
    process.env.VOICE_MODEL = "primary-asr";
    process.env.VOICE_FALLBACK_MODEL = "backup-asr";
    process.env.OPENCLAW_VOICE_LOG = path.join(temp, "voice_transcribe.jsonl");

    const appPort = await listen(app);
    const voice = await requestJson(appPort, "/api/voice/transcribe?filename=sample.webm", {
      method: "POST",
      headers: { "content-type": "audio/wav" },
      body: createTestWavBuffer() as unknown as BodyInit,
    });

    assert.equal(voice.ok, true, JSON.stringify(voice));
    assert.equal(voice.transcript, "打开红灯");
    assert.equal(voice.model, "backup-asr");
    assert.deepEqual(seenModels, ["primary-asr", "backup-asr"]);
  } finally {
    app.close();
    mockVoice.close();
    restoreEnv(env);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("/api/voice/transcribe rejects invalid short audio before calling upstream ASR", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-voice-invalid-"));
  const env = envSnapshot(VOICE_ENV_NAMES);
  let upstreamCalls = 0;
  const mockVoice = createServer(async (_req, res) => {
    upstreamCalls += 1;
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "should not be called" }));
  });
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    const mockPort = await listen(mockVoice);
    clearEnv(VOICE_ENV_NAMES);
    process.env.OPENCLAW_ENV_FILE = path.join(temp, "missing.env");
    process.env.VOICE_BASE_URL = `http://127.0.0.1:${mockPort}`;
    process.env.VOICE_API_KEY = "voice-key";
    process.env.VOICE_MODEL = "primary-asr";
    process.env.OPENCLAW_VOICE_LOG = path.join(temp, "voice_transcribe.jsonl");

    const appPort = await listen(app);
    const voice = await requestJson(appPort, "/api/voice/transcribe?filename=broken.webm", {
      method: "POST",
      headers: { "content-type": "audio/webm" },
      body: Buffer.from("x") as unknown as BodyInit,
    });

    assert.equal(voice.ok, false, JSON.stringify(voice));
    assert.match(String(voice.error ?? ""), /录音文件解码失败/);
    assert.equal(upstreamCalls, 0);
    const voiceLog = JSON.parse(readFileSync(process.env.OPENCLAW_VOICE_LOG ?? "", "utf8").trim()) as JsonRecord;
    assert.equal(voiceLog.status, "local_decode_failed");
    assert.equal(voiceLog.input_filename, "broken.webm");
  } finally {
    app.close();
    mockVoice.close();
    restoreEnv(env);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("/api/voice/transcribe maps upstream decode 400 to friendly error without fallback retry", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-voice-upstream-decode-"));
  const env = envSnapshot(VOICE_ENV_NAMES);
  let upstreamCalls = 0;
  const mockVoice = createServer(async (_req, res) => {
    upstreamCalls += 1;
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "Failed to decode audio: end of stream", type: "invalid_request_error", param: "file", code: null } }));
  });
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    const mockPort = await listen(mockVoice);
    clearEnv(VOICE_ENV_NAMES);
    process.env.OPENCLAW_ENV_FILE = path.join(temp, "missing.env");
    process.env.VOICE_BASE_URL = `http://127.0.0.1:${mockPort}`;
    process.env.VOICE_API_KEY = "voice-key";
    process.env.VOICE_MODEL = "primary-asr";
    process.env.VOICE_FALLBACK_MODEL = "backup-asr";
    process.env.OPENCLAW_VOICE_LOG = path.join(temp, "voice_transcribe.jsonl");

    const appPort = await listen(app);
    const voice = await requestJson(appPort, "/api/voice/transcribe?filename=sample.webm", {
      method: "POST",
      headers: { "content-type": "audio/wav" },
      body: createTestWavBuffer() as unknown as BodyInit,
    });

    assert.equal(voice.ok, false, JSON.stringify(voice));
    assert.equal(voice.model, "primary-asr");
    assert.match(String(voice.error ?? ""), /录音文件解码失败/);
    assert.doesNotMatch(String(voice.error ?? ""), /Voice HTTP 400|Failed to decode audio/);
    assert.equal(upstreamCalls, 1);
    const voiceLog = JSON.parse(readFileSync(process.env.OPENCLAW_VOICE_LOG ?? "", "utf8").trim()) as JsonRecord;
    assert.equal(voiceLog.status, "upstream_decode_failed");
    assert.deepEqual(voiceLog.attempted_models, ["primary-asr"]);
  } finally {
    app.close();
    mockVoice.close();
    restoreEnv(env);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("/api/voice/transcribe returns a clear error when voice config is missing", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-voice-missing-"));
  const env = envSnapshot(VOICE_ENV_NAMES);
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    clearEnv(VOICE_ENV_NAMES);
    process.env.OPENCLAW_ENV_FILE = path.join(temp, "missing.env");

    const appPort = await listen(app);
    const voice = await requestJson(appPort, "/api/voice/transcribe", {
      method: "POST",
      headers: { "content-type": "audio/webm" },
      body: Buffer.from("fake-audio") as unknown as BodyInit,
    });

    assert.equal(voice.ok, false, JSON.stringify(voice));
    assert.equal(voice.transcript, "");
    assert.match(String(voice.error ?? ""), /语音转写未配置/);
    assert.match(String(voice.error ?? ""), /VOICE_BASE_URL/);
    assert.match(String(voice.error ?? ""), /VOICE_API_KEY/);
  } finally {
    app.close();
    restoreEnv(env);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("web session API persists /api/chat session_id and restores messages after refresh", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-web-session-"));
  const sessionLog = path.join(temp, "web_sessions.jsonl");
  const dialogueLog = path.join(temp, "dialogue.jsonl");
  const envSnapshot = {
    OPENCLAW_SESSION_LOG: process.env.OPENCLAW_SESSION_LOG,
    OPENCLAW_DIALOGUE_LOG: process.env.OPENCLAW_DIALOGUE_LOG,
    OPENCLAW_ENV_FILE: process.env.OPENCLAW_ENV_FILE,
    OPENCLAW_DISABLE_CODEGEN: process.env.OPENCLAW_DISABLE_CODEGEN,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
    LLM_TIMEOUT_MS: process.env.LLM_TIMEOUT_MS,
  };
  const mockLlm = createServer(async (req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/chat/completions");
    const raw = await collectRequestBody(req);
    const payload = JSON.parse(raw) as { messages?: Array<{ content?: string }> };
    const systemPrompt = String(payload.messages?.[0]?.content ?? "");
    const content = systemPrompt.includes("工具调用计划")
      ? JSON.stringify({
          intent: "read",
          tool_name: "read_temperature_humidity",
          tool_args: { hardware: "sim" },
          natural_language_intent: "读取当前温湿度",
          plan: ["读取 SIM 温湿度", "返回真实工具结果"],
          requires_tool: true,
          response_hint: "",
        })
      : "会话持久化测试回复：已基于 SIM 工具结果完成读取。";
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    const mockLlmPort = await listen(mockLlm);
    process.env.OPENCLAW_SESSION_LOG = sessionLog;
    process.env.OPENCLAW_DIALOGUE_LOG = dialogueLog;
    process.env.OPENCLAW_DISABLE_CODEGEN = "1";
    process.env.LLM_PROVIDER = "openai_compatible";
    process.env.LLM_BASE_URL = `http://127.0.0.1:${mockLlmPort}`;
    process.env.LLM_API_KEY = "test-key";
    process.env.LLM_MODEL = "test-model";
    process.env.LLM_TIMEOUT_MS = "5000";

    const appPort = await listen(app);
    const chat = await requestJson(appPort, "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        session_id: "contract-session-restore",
        instruction: "读取当前温湿度",
        hardware: "sim",
      }),
    });

    assert.equal(chat.ok, true, JSON.stringify(chat));
    assert.equal(chat.session_id, "contract-session-restore");
    assert.equal(chat.session_persistence_error, undefined);
    assert.equal(chat.planner, "openclaw_codegen");

    const events = readFileSync(sessionLog, "utf8")
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line) as JsonRecord);
    assert.ok(events.some((event) => event.type === "session_created" && event.session_id === "contract-session-restore"));
    assert.ok(
      events.some((event) => {
        const message = event.message as JsonRecord | undefined;
        return event.type === "message" && event.session_id === "contract-session-restore" && message?.role === "user" && message.text === "读取当前温湿度";
      }),
    );
    assert.ok(
      events.some((event) => {
        const message = event.message as JsonRecord | undefined;
        return event.type === "message" && event.session_id === "contract-session-restore" && message?.role === "agent";
      }),
    );

    const restored = await requestJson(appPort, "/api/sessions/current");
    assert.equal(restored.ok, true);
    const current = restored.session as JsonRecord;
    assert.equal(current.session_id, "contract-session-restore");
    assert.equal(current.title, "读取温湿度");
    const restoredMessages = (restored.messages as JsonRecord[]).filter((message) => message.role !== "system");
    assert.deepEqual(
      restoredMessages.map((message) => message.role),
      ["user", "agent"],
    );
    assert.equal(restoredMessages[0]?.text, "读取当前温湿度");
    assert.match(String(restoredMessages[1]?.text ?? ""), /会话持久化测试回复|当前温度/);
  } finally {
    app.close();
    mockLlm.close();
    restoreEnv(envSnapshot);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("general OpenClaw help question uses knowledge lookup without hardware execution", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-help-chat-"));
  const sessionLog = path.join(temp, "web_sessions.jsonl");
  const dialogueLog = path.join(temp, "dialogue.jsonl");
  const envSnapshot = {
    OPENCLAW_SESSION_LOG: process.env.OPENCLAW_SESSION_LOG,
    OPENCLAW_DIALOGUE_LOG: process.env.OPENCLAW_DIALOGUE_LOG,
    OPENCLAW_ENV_FILE: process.env.OPENCLAW_ENV_FILE,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
    LLM_TIMEOUT_MS: process.env.LLM_TIMEOUT_MS,
  };
  const mockLlm = createServer(async (req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/chat/completions");
    const raw = await collectRequestBody(req);
    const payload = JSON.parse(raw) as { messages?: Array<{ content?: string }> };
    const systemPrompt = String(payload.messages?.[0]?.content ?? "");
    const content = systemPrompt.includes("工具调用计划")
      ? JSON.stringify({
          intent: "answer",
          tool_name: "answer_hardware_question",
          tool_args: {},
          natural_language_intent: "说明 OpenClaw 控制台使用方法",
          plan: ["直接回答使用说明，不执行硬件工具"],
          requires_tool: false,
          response_hint: "说明 Chat 会解析自然语言，明确硬件指令才会调用工具。",
        })
      : "OpenClaw 使用说明：在 Chat 输入读取温湿度、控制三色灯或温度联动等明确硬件指令；普通帮助问题只回答说明，不执行硬件工具。";
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    const mockLlmPort = await listen(mockLlm);
    process.env.OPENCLAW_SESSION_LOG = sessionLog;
    process.env.OPENCLAW_DIALOGUE_LOG = dialogueLog;
    process.env.LLM_PROVIDER = "openai_compatible";
    process.env.LLM_BASE_URL = `http://127.0.0.1:${mockLlmPort}`;
    process.env.LLM_API_KEY = "test-key";
    process.env.LLM_MODEL = "test-model";
    process.env.LLM_TIMEOUT_MS = "5000";

    const appPort = await listen(app);
    const chat = await requestJson(appPort, "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        session_id: "contract-general-help",
        instruction: "OpenClaw 控制台怎么使用？",
        hardware: "sim",
      }),
    });

    assert.equal(chat.ok, true, JSON.stringify(chat));
    assert.match(String(chat.reply ?? ""), /OpenClaw 使用说明/);
    assert.equal(chat.planner, "openclaw_agent");
    const toolCalls = Array.isArray(chat.tool_calls) ? chat.tool_calls : [];
    assert.equal(toolCalls.length, 1);
    assert.equal(asRecord(toolCalls[0]).name, "hardware_knowledge_lookup");
    assert.equal(asRecord(asRecord(toolCalls[0]).result).query_type, "capability_overview");
    const taskOutput = asRecord(asRecord(asRecord(chat.payload).result).task_output);
    assert.equal(taskOutput.action, "resource_lookup");
    assert.ok(Array.isArray(taskOutput.matched_tools));
  } finally {
    app.close();
    mockLlm.close();
    restoreEnv(envSnapshot);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("/api/chat returns promptly for explicit hardware instructions", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-fast-chat-"));
  const sessionLog = path.join(temp, "web_sessions.jsonl");
  const dialogueLog = path.join(temp, "dialogue.jsonl");
  const envSnapshot = {
    OPENCLAW_SESSION_LOG: process.env.OPENCLAW_SESSION_LOG,
    OPENCLAW_DIALOGUE_LOG: process.env.OPENCLAW_DIALOGUE_LOG,
    OPENCLAW_LLM_PLANNER_FAST_TIMEOUT_MS: process.env.OPENCLAW_LLM_PLANNER_FAST_TIMEOUT_MS,
    OPENCLAW_DISABLE_CODEGEN: process.env.OPENCLAW_DISABLE_CODEGEN,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
    LLM_TIMEOUT_MS: process.env.LLM_TIMEOUT_MS,
  };
  const mockLlm = createServer(async (req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/chat/completions");
    await collectRequestBody(req);
    setTimeout(() => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  intent: "read",
                  tool_name: "read_temperature_humidity",
                  tool_args: { hardware: "sim" },
                  natural_language_intent: "读取当前温湿度",
                  plan: ["读取 SIM 温湿度"],
                  requires_tool: true,
                  response_hint: "",
                }),
              },
            },
          ],
        }),
      );
    }, 250);
  });
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    const mockLlmPort = await listen(mockLlm);
    process.env.OPENCLAW_SESSION_LOG = sessionLog;
    process.env.OPENCLAW_DIALOGUE_LOG = dialogueLog;
    process.env.OPENCLAW_LLM_PLANNER_FAST_TIMEOUT_MS = "25";
    process.env.OPENCLAW_DISABLE_CODEGEN = "1";
    process.env.LLM_PROVIDER = "openai_compatible";
    process.env.LLM_BASE_URL = `http://127.0.0.1:${mockLlmPort}`;
    process.env.LLM_API_KEY = "test-key";
    process.env.LLM_MODEL = "test-model";
    process.env.LLM_TIMEOUT_MS = "2000";

    const appPort = await listen(app);
    const started = performance.now();
    const chat = await requestJson(appPort, "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        session_id: "contract-fast-path",
        instruction: "读取当前温湿度",
        hardware: "sim",
      }),
      signal: AbortSignal.timeout(1500),
    });
    const elapsedMs = performance.now() - started;

    assert.equal(chat.ok, true, JSON.stringify(chat));
    assert.equal(chat.planner, "openclaw_codegen");
    assert.equal((chat.payload as JsonRecord).intent, "read");
    assert.equal(asRecord(asRecord(asRecord(chat.payload).result).task_output).action, "read");
    assert.ok(elapsedMs < 1500, `expected fast path response before UI fetch timeout, got ${elapsedMs}ms`);
  } finally {
    app.close();
    mockLlm.close();
    restoreEnv(envSnapshot);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("/api/status preserves last known tricolor light state after sensor reads", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-light-status-"));
  const dialogueLog = path.join(temp, "dialogue.jsonl");
  const envSnapshot = {
    OPENCLAW_DIALOGUE_LOG: process.env.OPENCLAW_DIALOGUE_LOG,
  };
  const entries = [
    {
      time: "2026-05-18T10:00:00.000Z",
      instruction: "三色灯变绿",
      stage: "execution_result",
      payload: {
        ok: true,
        task_output: {
          ok: true,
          action: "light",
          port: "/dev/ttyUSB0",
          light: "green",
          mode: "steady",
          count: 5,
          address: "0x01",
        },
      },
    },
    {
      time: "2026-05-18T10:00:10.000Z",
      instruction: "读取当前温湿度",
      stage: "execution_result",
      payload: {
        ok: true,
        task_output: {
          ok: true,
          action: "read",
          port: "/dev/ttyUSB1",
          temperature_c: 25.6,
          humidity_rh: 55.2,
        },
      },
    },
  ];
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "remote" }));

  try {
    process.env.OPENCLAW_DIALOGUE_LOG = dialogueLog;
    writeFileSync(dialogueLog, `${entries.map((entry) => JSON.stringify(entry)).join("\n")}\n`, "utf8");
    const appPort = await listen(app);
    const status = await requestJson(appPort, "/api/status");
    const state = asRecord(status.state);

    assert.equal(state.temperature, 25.6);
    assert.equal(state.humidity, 55.2);
    assert.equal(state.light, "green");
    assert.equal(state.light_mode, "steady");
    assert.equal(state.light_source_time, "2026-05-18T10:00:00.000Z");
  } finally {
    app.close();
    restoreEnv(envSnapshot);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("/api/chat rejects explicit hardware commands when LLM is not configured", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-fast-chat-no-llm-"));
  const sessionLog = path.join(temp, "web_sessions.jsonl");
  const dialogueLog = path.join(temp, "dialogue.jsonl");
  const envSnapshot = {
    OPENCLAW_SESSION_LOG: process.env.OPENCLAW_SESSION_LOG,
    OPENCLAW_DIALOGUE_LOG: process.env.OPENCLAW_DIALOGUE_LOG,
    OPENCLAW_ENV_FILE: process.env.OPENCLAW_ENV_FILE,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
  };
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    process.env.OPENCLAW_SESSION_LOG = sessionLog;
    process.env.OPENCLAW_DIALOGUE_LOG = dialogueLog;
    process.env.OPENCLAW_ENV_FILE = path.join(temp, "missing.env");
    delete process.env.LLM_PROVIDER;
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_MODEL;

    const appPort = await listen(app);
    const chat = await requestJson(appPort, "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        session_id: "contract-fast-path-no-llm",
        instruction: "读取当前温湿度",
        hardware: "sim",
      }),
    });

    assert.equal(chat.ok, false, JSON.stringify(chat));
    assert.equal(chat.planner, "openclaw_agent_unconfigured");
    assert.match(String(chat.error ?? ""), /LLM 未配置/);
    assert.equal(chat.payload, null);
  } finally {
    app.close();
    restoreEnv(envSnapshot);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("/api/chat answers capability questions without treating them as hardware commands", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-capability-question-"));
  const sessionLog = path.join(temp, "web_sessions.jsonl");
  const dialogueLog = path.join(temp, "dialogue.jsonl");
  const envSnapshot = {
    OPENCLAW_SESSION_LOG: process.env.OPENCLAW_SESSION_LOG,
    OPENCLAW_DIALOGUE_LOG: process.env.OPENCLAW_DIALOGUE_LOG,
    OPENCLAW_ENV_FILE: process.env.OPENCLAW_ENV_FILE,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
  };
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    process.env.OPENCLAW_SESSION_LOG = sessionLog;
    process.env.OPENCLAW_DIALOGUE_LOG = dialogueLog;
    process.env.OPENCLAW_ENV_FILE = path.join(temp, "missing.env");
    delete process.env.LLM_PROVIDER;
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_MODEL;

    const appPort = await listen(app);
    const chat = await requestJson(appPort, "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        session_id: "contract-capability-question",
        instruction: "你好 请你给我介绍一下 你可以干什么",
        hardware: "sim",
      }),
    });

    assert.equal(chat.ok, true, JSON.stringify(chat));
    assert.equal(chat.planner, "openclaw_agent_offline_answer");
    assert.equal(chat.intent, "answer");
    const toolCalls = Array.isArray(chat.tool_calls) ? chat.tool_calls : [];
    assert.equal(toolCalls.length, 1);
    assert.equal(asRecord(toolCalls[0]).name, "hardware_knowledge_lookup");
    assert.match(String(chat.reply ?? ""), /知识库/);
    assert.match(String(chat.reply ?? ""), /读取当前温湿度/);
    assert.throws(() => readFileSync(dialogueLog, "utf8"));
  } finally {
    app.close();
    restoreEnv(envSnapshot);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("/api/chat answers broad knowledge questions from the local knowledge base", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-knowledge-question-"));
  const sessionLog = path.join(temp, "web_sessions.jsonl");
  const dialogueLog = path.join(temp, "dialogue.jsonl");
  const envSnapshot = {
    OPENCLAW_SESSION_LOG: process.env.OPENCLAW_SESSION_LOG,
    OPENCLAW_DIALOGUE_LOG: process.env.OPENCLAW_DIALOGUE_LOG,
    OPENCLAW_ENV_FILE: process.env.OPENCLAW_ENV_FILE,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
  };
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "remote" }));

  try {
    process.env.OPENCLAW_SESSION_LOG = sessionLog;
    process.env.OPENCLAW_DIALOGUE_LOG = dialogueLog;
    process.env.OPENCLAW_ENV_FILE = path.join(temp, "missing.env");
    delete process.env.LLM_PROVIDER;
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_MODEL;

    const appPort = await listen(app);
    const chat = await requestJson(appPort, "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        session_id: "contract-knowledge-capability",
        instruction: "请你说说 你能干什么",
        hardware: "remote",
      }),
    });

    assert.equal(chat.ok, true, JSON.stringify(chat));
    assert.equal(chat.planner, "openclaw_agent_offline_answer");
    assert.equal(chat.intent, "answer");
    const taskOutput = asRecord(asRecord(asRecord(chat.payload).result).task_output);
    assert.equal(taskOutput.action, "resource_lookup");
    assert.ok(Array.isArray(taskOutput.answer_sections));
    assert.match(String(chat.reply ?? ""), /知识库回答/);
    assert.match(String(chat.reply ?? ""), /我能做什么/);
    assert.match(String(chat.reply ?? ""), /读取 WS105\/WS115/);
    assert.match(String(chat.reply ?? ""), /不会误触发真实硬件|不会误触发设备/);
    assert.throws(() => readFileSync(dialogueLog, "utf8"));
  } finally {
    app.close();
    restoreEnv(envSnapshot);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("/api/chat uses knowledge base limits for unsupported blue light questions", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-knowledge-limit-"));
  const sessionLog = path.join(temp, "web_sessions.jsonl");
  const dialogueLog = path.join(temp, "dialogue.jsonl");
  const envSnapshot = {
    OPENCLAW_SESSION_LOG: process.env.OPENCLAW_SESSION_LOG,
    OPENCLAW_DIALOGUE_LOG: process.env.OPENCLAW_DIALOGUE_LOG,
    OPENCLAW_ENV_FILE: process.env.OPENCLAW_ENV_FILE,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
  };
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    process.env.OPENCLAW_SESSION_LOG = sessionLog;
    process.env.OPENCLAW_DIALOGUE_LOG = dialogueLog;
    process.env.OPENCLAW_ENV_FILE = path.join(temp, "missing.env");
    delete process.env.LLM_PROVIDER;
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_MODEL;

    const appPort = await listen(app);
    const chat = await requestJson(appPort, "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        session_id: "contract-knowledge-blue-light",
        instruction: "三色灯支持蓝灯吗？",
        hardware: "sim",
      }),
    });

    assert.equal(chat.ok, true, JSON.stringify(chat));
    const toolCalls = Array.isArray(chat.tool_calls) ? chat.tool_calls : [];
    assert.equal(asRecord(toolCalls[0]).name, "hardware_knowledge_lookup");
    assert.match(String(chat.reply ?? ""), /不支持蓝灯/);
    assert.match(String(chat.reply ?? ""), /red\/yellow\/green\/off|红、黄、绿/);
    assert.throws(() => readFileSync(dialogueLog, "utf8"));
  } finally {
    app.close();
    restoreEnv(envSnapshot);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("web chat answers usage questions with knowledge evidence and no hardware execution", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-web-chat-direct-"));
  const sessionLog = path.join(temp, "web_sessions.jsonl");
  const dialogueLog = path.join(temp, "dialogue.jsonl");
  const envSnapshot = {
    OPENCLAW_SESSION_LOG: process.env.OPENCLAW_SESSION_LOG,
    OPENCLAW_DIALOGUE_LOG: process.env.OPENCLAW_DIALOGUE_LOG,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
    LLM_TIMEOUT_MS: process.env.LLM_TIMEOUT_MS,
  };
  let llmCalls = 0;
  const mockLlm = createServer(async (req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/chat/completions");
    llmCalls += 1;
    const raw = await collectRequestBody(req);
    const payload = JSON.parse(raw) as { messages?: Array<{ content?: string }> };
    const systemPrompt = String(payload.messages?.[0]?.content ?? "");
    assert.match(systemPrompt, /直接面向 Web Chat 用户回答问题/);
    assert.match(systemPrompt, /知识库检索结果/);
    assert.doesNotMatch(systemPrompt, /工具调用计划/);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "你可以通过 Web Chat 提问系统用法，也可以明确说读取温湿度、控制红黄绿灯或触发警报；普通咨询不会执行硬件。" } }] }));
  });
  const app = createServer(createOpenClawRequestHandler({ port: 0, hardware: "sim" }));

  try {
    const mockLlmPort = await listen(mockLlm);
    process.env.OPENCLAW_SESSION_LOG = sessionLog;
    process.env.OPENCLAW_DIALOGUE_LOG = dialogueLog;
    process.env.LLM_PROVIDER = "openai_compatible";
    process.env.LLM_BASE_URL = `http://127.0.0.1:${mockLlmPort}`;
    process.env.LLM_API_KEY = "test-key";
    process.env.LLM_MODEL = "test-model";
    process.env.LLM_TIMEOUT_MS = "5000";

    const appPort = await listen(app);
    const chat = await requestJson(appPort, "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        session_id: "contract-direct-chat",
        instruction: "请你教我一下如何使用这一整个系统",
        hardware: "sim",
      }),
    });

    assert.equal(chat.ok, true, JSON.stringify(chat));
    assert.equal(chat.planner, "openclaw_agent");
    const toolCalls = Array.isArray(chat.tool_calls) ? chat.tool_calls : [];
    assert.equal(toolCalls.length, 1);
    assert.equal(asRecord(toolCalls[0]).name, "hardware_knowledge_lookup");
    assert.match(String(chat.reply), /普通咨询不会执行硬件/);
    assert.equal(llmCalls, 1);
    assert.equal(readFileSync(sessionLog, "utf8").includes("contract-direct-chat"), true);
    assert.throws(() => readFileSync(dialogueLog, "utf8"));
  } finally {
    app.close();
    mockLlm.close();
    restoreEnv(envSnapshot);
    rmSync(temp, { recursive: true, force: true });
  }
});

test("LLM JSON extractor accepts fenced JSON", () => {
  const parsed = extractJsonObject('```json\n{"tool_name":"serial_doctor"}\n```');
  assert.equal(parsed.tool_name, "serial_doctor");
});

test("LLM content extractor accepts OpenAI-compatible text variants", () => {
  assert.equal(
    extractChatContent({
      choices: [{ message: { content: [{ type: "text", text: "数组文本" }] } }],
    }),
    "数组文本",
  );
  assert.equal(
    extractChatContent({
      choices: [{ text: "choice text" }],
    }),
    "choice text",
  );
});

test("LLM stream extractor ignores reasoning chunks and joins content chunks", () => {
  const text = [
    'data: {"choices":[{"delta":{"reasoning_content":"internal"}}]}',
    'data: {"choices":[{"delta":{"content":"正式"}}]}',
    'data: {"choices":[{"delta":{"content":"回复"}}]}',
    "data: [DONE]",
  ].join("\n");

  assert.equal(extractStreamChatContent(text), "正式回复");
});

test("link instruction keeps true branch red when otherwise branch is green", () => {
  const routed = routeInstruction({
    instruction: "温度超过 25°C 时三色灯变红并触发警报，否则变绿",
    hardware: "sim",
    host: "192.168.1.101",
    user: "root",
    sensorPort: "/dev/ttyUSB1",
    lightPort: "/dev/ttyUSB0",
    localPort: "AUTO",
    baud: 9600,
    sensorAddr: "AUTO",
    lightAddr: "0x01",
    log: "logs/dialogue.jsonl",
  });

  assert.equal(routed.intent, "link");
  assert.equal(routed.command[routed.command.indexOf("--above") + 1], "red");
  assert.equal(routed.command[routed.command.indexOf("--else") + 1], "green");
});

test("standalone alarm sound instruction routes to independent buzzer instead of light-only", () => {
  const routed = routeInstruction({
    instruction: "让警报声响起1s",
    hardware: "sim",
    host: "192.168.1.101",
    user: "root",
    sensorPort: "/dev/ttyUSB1",
    lightPort: "/dev/ttyUSB0",
    localPort: "AUTO",
    baud: 9600,
    sensorAddr: "AUTO",
    lightAddr: "0x01",
    log: "logs/dialogue.jsonl",
  });

  assert.equal(routed.intent, "alarm");
  assert.equal(routed.command[routed.command.indexOf("--color") + 1], "off");
  assert.equal(routed.command[routed.command.indexOf("--mode") + 1], "steady");
  assert.equal(routed.command[routed.command.indexOf("--count") + 1], "1");
  assert.equal(routed.command[routed.command.indexOf("--interval") + 1], "0.5");
  assert.equal(routed.command[routed.command.indexOf("--sound") + 1], "true");
  assert.equal(routed.command[routed.command.indexOf("--sound-only") + 1], "true");
  assert.equal(routed.command[routed.command.indexOf("--duration-sec") + 1], "1");
});

test("alarm duration in seconds is not treated as blink count", () => {
  const routed = routeInstruction({
    instruction: "请你让红灯持续闪烁并且发出警报7s",
    hardware: "sim",
    host: "192.168.1.101",
    user: "root",
    sensorPort: "/dev/ttyUSB1",
    lightPort: "/dev/ttyUSB0",
    localPort: "AUTO",
    baud: 9600,
    sensorAddr: "AUTO",
    lightAddr: "0x01",
    log: "logs/dialogue.jsonl",
  });

  assert.equal(routed.intent, "alarm");
  assert.equal(routed.command[routed.command.indexOf("--color") + 1], "red");
  assert.equal(routed.command[routed.command.indexOf("--mode") + 1], "flash");
  assert.equal(routed.command[routed.command.indexOf("--count") + 1], "1");
  assert.equal(routed.command[routed.command.indexOf("--duration-sec") + 1], "7");
});

test("alarm sound instruction can select a physical track", () => {
  const routed = routeInstruction({
    instruction: "让第2首警报声响起1s",
    hardware: "sim",
    host: "192.168.1.101",
    user: "root",
    sensorPort: "/dev/ttyUSB1",
    lightPort: "/dev/ttyUSB0",
    localPort: "AUTO",
    baud: 9600,
    sensorAddr: "AUTO",
    lightAddr: "0x01",
    log: "logs/dialogue.jsonl",
  });

  assert.equal(routed.intent, "alarm");
  assert.equal(routed.command[routed.command.indexOf("--sound-track") + 1], "2");
});

test("runner compiles and captures simulated task output", () => {
  const runner = path.join(ROOT, "dist-js", "scripts", "run_agent_task.js");
  const task = path.join(ROOT, "dist-js", "generated", "current_task.js");
  const completed = spawnSync(
    process.execPath,
    [runner, "--instruction", "读取当前温湿度", "--", process.execPath, task, "read", "--port", "SIM"],
    { cwd: ROOT, encoding: "utf8" },
  );

  assert.equal(completed.status, 0, completed.stderr);
  const result = JSON.parse(completed.stdout);
  assert.equal(result.ok, true);
  assert.equal(result.stage, "execution_result");
  assert.equal(result.task_output.action, "read");
});

test("history exporter creates HTML from dialogue JSONL", () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-history-"));
  const log = path.join(temp, "dialogue.jsonl");
  const out = path.join(temp, "history.html");
  writeFileSync(
    log,
    JSON.stringify({
      time: "2026-05-17T10:00:00+08:00",
      instruction: "读取当前温湿度",
      stage: "execution_result",
      payload: { ok: true, task_output: { temperature_c: 26.3, humidity_rh: 55 } },
    }) + "\n",
    "utf8",
  );

  const exporter = path.join(ROOT, "dist-js", "scripts", "export_history_html.js");
  const completed = spawnSync(process.execPath, [exporter, "--log", log, "--out", out], { cwd: ROOT, encoding: "utf8" });

  assert.equal(completed.status, 0, completed.stderr);
  const html = readFileSync(out, "utf8");
  assert.match(html, /读取当前温湿度/);
  assert.match(html, /26\.3/);
  assert.match(html, /55/);
});

test("history exporter defaults to the global HTML report path", () => {
  const temp = mkdtempSync(path.join(tmpdir(), "icb-history-default-"));
  const log = path.join(temp, "dialogue.jsonl");
  const exporter = path.join(ROOT, "dist-js", "scripts", "export_history_html.js");
  const expected = "/Users/mychanging/Desktop/HTML报告/xfusion-q3-real-hardware-history.html";
  const mkdirs: string[] = [];
  const writes: Array<{ file: string; body: string }> = [];
  const consoleOutput: string[] = [];
  type SandboxRequire = ((id: string) => unknown) & { main?: unknown };

  writeFileSync(
    log,
    JSON.stringify({
      time: "2026-05-17T10:00:00+08:00",
      instruction: "读取当前温湿度",
      stage: "execution_result",
      payload: { ok: true, task_output: { temperature_c: 26.3, humidity_rh: 55 } },
    }) + "\n",
    "utf8",
  );

  try {
    const source = readFileSync(exporter, "utf8");
    const moduleRecord = { exports: {}, filename: exporter };
    const sandboxRequire: SandboxRequire = (id: string) => {
      if (id === "node:fs") {
        return {
          existsSync,
          readFileSync,
          mkdirSync: (dir: string) => {
            mkdirs.push(dir);
          },
          writeFileSync: (file: string, body: unknown) => {
            writes.push({ file, body: String(body) });
          },
        };
      }
      if (id === "node:path") {
        return path;
      }
      throw new Error(`unexpected require: ${id}`);
    };
    sandboxRequire.main = moduleRecord;

    runInNewContext(source, {
      require: sandboxRequire,
      module: moduleRecord,
      exports: moduleRecord.exports,
      __dirname: path.dirname(exporter),
      __filename: exporter,
      process: Object.assign(Object.create(process), {
        argv: [process.execPath, exporter, "--log", log],
        exitCode: undefined,
      }),
      console: {
        ...console,
        log: (value: unknown) => {
          consoleOutput.push(String(value));
        },
      },
    });

    assert.deepEqual(mkdirs, ["/Users/mychanging/Desktop/HTML报告"]);
    assert.equal(writes.length, 1);
    assert.equal(writes[0]?.file, expected);
    assert.equal(consoleOutput.at(-1), expected);
    assert.match(writes[0]?.body ?? "", /读取当前温湿度/);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
