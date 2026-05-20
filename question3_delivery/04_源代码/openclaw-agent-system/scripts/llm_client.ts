import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export type LlmProvider = "openai_compatible";
export type PlannedToolName =
  | "read_temperature_humidity"
  | "set_rgb_light"
  | "blink_rgb_light"
  | "trigger_alarm"
  | "temperature_condition_control"
  | "board_doctor"
  | "serial_doctor"
  | "export_dialogue_history"
  | "hardware_knowledge_lookup"
  | "open_attachment_resource"
  | "answer_hardware_question";

export interface LlmConfig {
  provider: LlmProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
  fallbackModel: string;
  timeoutMs: number;
  configured: boolean;
  missing: string[];
}

export interface PublicLlmStatus {
  provider: LlmProvider;
  base_url_present: boolean;
  api_key_present: boolean;
  model: string | null;
  fallback_model: string | null;
  configured: boolean;
  missing: string[];
}

export interface LlmToolPlan {
  intent: "read" | "light" | "link" | "status" | "resource" | "answer";
  tool_name: PlannedToolName;
  tool_args: Record<string, unknown>;
  natural_language_intent: string;
  plan: string[];
  requires_tool: boolean;
  response_hint?: string;
}

export interface LlmCallResult<T> {
  ok: boolean;
  value?: T;
  raw?: string;
  error?: string;
  model?: string;
  duration_ms: number;
  failure_kind?: string;
  diagnostics?: Record<string, unknown>;
}

function parseEnvFile(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) {
      continue;
    }
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

function localEnvFileCandidates(env: NodeJS.ProcessEnv): string[] {
  const explicit = env.OPENCLAW_ENV_FILE?.trim();
  if (explicit) {
    return [path.resolve(explicit)];
  }
  const candidates: string[] = [];
  for (const name of [".env", ".env.local"]) {
    candidates.push(path.join(process.cwd(), name));
  }
  return candidates;
}

function loadLocalEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  if (env !== process.env && !env.OPENCLAW_ENV_FILE) {
    return {};
  }
  const loaded: Record<string, string> = {};
  for (const file of localEnvFileCandidates(env)) {
    if (!existsSync(file)) {
      continue;
    }
    Object.assign(loaded, parseEnvFile(readFileSync(file, "utf8")));
  }
  return loaded;
}

function envFlag(value: string | undefined): boolean {
  return /^(1|true|yes|on)$/i.test(value?.trim() ?? "");
}

function isSiliconFlowVoiceEnv(env: Record<string, string | undefined>): boolean {
  return Boolean(env.SILICONFLOW_API_KEY || env.SILICONFLOW_VOICE_MODEL || env.SILICONFLOW_BASE_URL);
}

function splitModels(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[,\s]+/)
    .map((model) => model.trim())
    .filter(Boolean);
}

function audioExtension(filename: string, mimeType: string): string {
  const normalized = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (normalized.includes("mp4") || normalized.includes("m4a")) {
    return ".m4a";
  }
  if (normalized.includes("ogg")) {
    return ".ogg";
  }
  if (normalized.includes("wav")) {
    return ".wav";
  }
  if (normalized.includes("mpeg") || normalized.includes("mp3")) {
    return ".mp3";
  }
  if (normalized.includes("webm")) {
    return ".webm";
  }
  const existing = path.extname(filename || "").toLowerCase();
  if (/^\.[a-z0-9]{2,5}$/.test(existing)) {
    return existing;
  }
  return ".webm";
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export type VoiceProvider = "openai_compatible";

export interface VoiceConfig {
  provider: VoiceProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
  fallbackModels: string[];
  timeoutMs: number;
  language: string;
  prompt: string;
  responseFormat: string;
  reuseLlm: boolean;
  transcodeWav: boolean;
  configured: boolean;
  missing: string[];
}

function contentPartToText(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === "string") {
          return part;
        }
        if (!part || typeof part !== "object") {
          return "";
        }
        const record = part as Record<string, unknown>;
        return typeof record.text === "string"
          ? record.text
          : typeof record.content === "string"
            ? record.content
            : "";
      })
      .join("");
  }
  return "";
}

export function extractChatContent(payload: unknown, options: { allowReasoning?: boolean } = {}): string {
  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const choices = Array.isArray(record.choices) ? record.choices : [];
  const firstChoice = choices[0] && typeof choices[0] === "object" ? (choices[0] as Record<string, unknown>) : {};
  const message = firstChoice.message && typeof firstChoice.message === "object"
    ? (firstChoice.message as Record<string, unknown>)
    : {};
  const delta = firstChoice.delta && typeof firstChoice.delta === "object"
    ? (firstChoice.delta as Record<string, unknown>)
    : {};
  const candidates = [
    message.content,
    message.text,
    delta.content,
    firstChoice.text,
    record.output_text,
    ...(options.allowReasoning ? [message.reasoning_content, delta.reasoning_content] : []),
  ];
  for (const candidate of candidates) {
    const text = contentPartToText(candidate).trim();
    if (text) {
      return text;
    }
  }
  const error = record.error && typeof record.error === "object" ? (record.error as Record<string, unknown>) : {};
  if (typeof error.message === "string" && error.message.trim()) {
    throw new Error(`LLM 返回错误：${error.message}`);
  }
  throw new Error("LLM 响应缺少可用文本内容");
}

export function extractStreamChatContent(text: string, options: { allowReasoning?: boolean } = {}): string {
  const chunks: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("data:")) {
      continue;
    }
    const data = line.slice("data:".length).trim();
    if (!data || data === "[DONE]") {
      continue;
    }
    try {
      const payload = JSON.parse(data) as Record<string, unknown>;
      const choices = Array.isArray(payload.choices) ? payload.choices : [];
      const firstChoice = choices[0] && typeof choices[0] === "object" ? (choices[0] as Record<string, unknown>) : {};
      const delta = firstChoice.delta && typeof firstChoice.delta === "object"
        ? (firstChoice.delta as Record<string, unknown>)
        : {};
      const message = firstChoice.message && typeof firstChoice.message === "object"
        ? (firstChoice.message as Record<string, unknown>)
        : {};
      const content = [
        delta.content,
        delta.text,
        message.content,
        message.text,
        firstChoice.text,
        payload.output_text,
        ...(options.allowReasoning ? [delta.reasoning_content, message.reasoning_content] : []),
      ]
        .map(contentPartToText)
        .join("");
      if (content) {
        chunks.push(content);
      }
    } catch {
      // Ignore malformed SSE comments/heartbeat lines and keep accumulating content.
    }
  }
  return chunks.join("").trim();
}

export function getLlmConfig(env: NodeJS.ProcessEnv = process.env): LlmConfig {
  const merged = { ...loadLocalEnv(env), ...env };
  const rawProvider = (merged.LLM_PROVIDER || merged.OPENCLAW_LLM_PROVIDER || "openai_compatible").trim();
  const provider = (rawProvider === "openai" || rawProvider === "competition" ? "openai_compatible" : rawProvider) as LlmProvider;
  const baseUrl = (merged.LLM_BASE_URL || merged.COMPETITION_BASE_URL || merged.OPENAI_BASE_URL || "").trim().replace(/\/+$/, "");
  const apiKey = (merged.LLM_API_KEY || merged.COMPETITION_API_KEY || merged.OPENAI_API_KEY || "").trim();
  const model = (merged.LLM_MODEL || merged.COMPETITION_MODEL || merged.OPENAI_MODEL || "").trim();
  const fallbackModel = (merged.LLM_FALLBACK_MODEL || merged.COMPETITION_FALLBACK_MODEL || merged.OPENAI_FALLBACK_MODEL || "").trim();
  const timeoutMs = Number(merged.LLM_TIMEOUT_MS || merged.COMPETITION_TIMEOUT_MS || merged.OPENAI_TIMEOUT_MS || 12000);
  const missing = [
    provider === "openai_compatible" ? "" : "LLM_PROVIDER=openai_compatible",
    baseUrl ? "" : "LLM_BASE_URL",
    apiKey ? "" : "LLM_API_KEY",
    model ? "" : "LLM_MODEL",
  ].filter(Boolean);
  return {
    provider: "openai_compatible",
    baseUrl,
    apiKey,
    model,
    fallbackModel,
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 12000,
    configured: missing.length === 0,
    missing,
  };
}

export function publicLlmStatus(config = getLlmConfig()): PublicLlmStatus {
  return {
    provider: config.provider,
    base_url_present: Boolean(config.baseUrl),
    api_key_present: Boolean(config.apiKey),
    model: config.model || null,
    fallback_model: config.fallbackModel || null,
    configured: config.configured,
    missing: config.missing,
  };
}

function endpointFor(config: LlmConfig): string {
  return `${config.baseUrl.replace(/\/+$/, "")}/chat/completions`;
}

async function postChat(
  config: LlmConfig,
  messages: ChatMessage[],
  temperature: number,
  maxTokens = 700,
  options: { allowReasoning?: boolean; stream?: boolean } = {},
): Promise<LlmCallResult<string>> {
  const started = performance.now();
  if (!config.configured) {
      return {
        ok: false,
        error: `LLM 未配置：缺少 ${config.missing.join(", ")}`,
        model: config.model,
        duration_ms: Math.round(performance.now() - started),
      };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const response = await fetch(endpointFor(config), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: options.stream === true,
      }),
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      return {
        ok: false,
        raw: text,
        error: `LLM HTTP ${response.status}: ${text.slice(0, 500)}`,
        model: config.model,
        duration_ms: Math.round(performance.now() - started),
      };
    }
    let content: string;
    try {
      content = text.trim().startsWith("data:")
        ? extractStreamChatContent(text, options)
        : extractChatContent(JSON.parse(text) as unknown, options);
      if (!content) {
        throw new Error("LLM 响应缺少可用文本内容");
      }
    } catch (error) {
      return {
        ok: false,
        raw: text,
        error: error instanceof Error ? error.message : String(error),
        model: config.model,
        duration_ms: Math.round(performance.now() - started),
      };
    }
    return {
      ok: true,
      value: content,
      raw: text,
      model: config.model,
      duration_ms: Math.round(performance.now() - started),
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      model: config.model,
      duration_ms: Math.round(performance.now() - started),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function postChatWithRetry(
  config: LlmConfig,
  attempts: Array<{ messages: ChatMessage[]; temperature: number; maxTokens: number; timeoutMs?: number; allowReasoning?: boolean; stream?: boolean }>,
): Promise<LlmCallResult<string>> {
  const started = performance.now();
  const errors: string[] = [];
  let raw = "";
  const models = [config.model, config.fallbackModel].filter((model, index, list): model is string => Boolean(model) && list.indexOf(model) === index);
  for (const attempt of attempts) {
    for (const model of models) {
      const streamModes = attempt.stream === undefined ? [false, true] : [attempt.stream];
      for (const stream of streamModes) {
        const result = await postChat(
          { ...config, model, timeoutMs: attempt.timeoutMs ?? config.timeoutMs },
          attempt.messages,
          attempt.temperature,
          attempt.maxTokens,
          { allowReasoning: attempt.allowReasoning, stream },
        );
        raw = result.raw ?? raw;
        if (result.ok && result.value) {
          return {
            ...result,
            duration_ms: Math.round(performance.now() - started),
          };
        }
        errors.push(`${model}${stream ? "/stream" : ""}: ${result.error ?? "unknown LLM error"}`);
      }
    }
  }
  return {
    ok: false,
    raw,
    error: errors.join("；retry: "),
    model: config.model,
    duration_ms: Math.round(performance.now() - started),
  };
}

export function getVoiceConfig(env: NodeJS.ProcessEnv = process.env): VoiceConfig {
  const merged = { ...loadLocalEnv(env), ...env };
  const llm = getLlmConfig(env);
  const rawProvider = (merged.VOICE_PROVIDER || "openai_compatible").trim();
  const provider = (rawProvider === "openai" ? "openai_compatible" : rawProvider) as VoiceProvider;
  const reuseLlm = envFlag(merged.VOICE_REUSE_LLM) || envFlag(merged.OPENCLAW_VOICE_REUSE_LLM);
  const useSiliconFlowDefaults = isSiliconFlowVoiceEnv(merged);
  const explicitApiKey = (
    merged.VOICE_API_KEY ||
    merged.SILICONFLOW_API_KEY ||
    merged.OPENAI_VOICE_API_KEY ||
    merged.OPENAI_API_KEY ||
    ""
  ).trim();
  const apiKey = (explicitApiKey || (reuseLlm ? llm.apiKey : "")).trim();
  const explicitBaseUrl = (merged.VOICE_BASE_URL || merged.SILICONFLOW_BASE_URL || merged.OPENAI_VOICE_BASE_URL || "").trim();
  const baseUrl = (explicitBaseUrl || (reuseLlm ? llm.baseUrl : useSiliconFlowDefaults ? "https://api.siliconflow.cn/v1" : ""))
    .trim()
    .replace(/\/+$/, "");
  const model = (merged.VOICE_MODEL || merged.SILICONFLOW_VOICE_MODEL || merged.OPENAI_VOICE_MODEL || "FunAudioLLM/SenseVoiceSmall").trim();
  const fallbackModels = splitModels(merged.VOICE_FALLBACK_MODELS || merged.VOICE_FALLBACK_MODEL || "TeleAI/TeleSpeechASR").filter(
    (fallbackModel) => fallbackModel !== model,
  );
  const timeoutMs = Number(merged.VOICE_TIMEOUT_MS || 20000);
  const language = (merged.VOICE_LANGUAGE || "").trim();
  const prompt = (merged.VOICE_PROMPT || "").trim();
  const responseFormat = (merged.VOICE_RESPONSE_FORMAT || "").trim();
  const transcodeWav = !/^(0|false|no|off)$/i.test((merged.VOICE_TRANSCODE_WAV || "").trim());
  const missing = [
    provider === "openai_compatible" ? "" : "VOICE_PROVIDER=openai_compatible",
    baseUrl ? "" : "VOICE_BASE_URL",
    apiKey ? "" : "VOICE_API_KEY",
    model ? "" : "VOICE_MODEL",
  ].filter(Boolean);
  return {
    provider: "openai_compatible",
    baseUrl,
    apiKey,
    model,
    fallbackModels,
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 20000,
    language,
    prompt,
    responseFormat,
    reuseLlm,
    transcodeWav,
    configured: missing.length === 0,
    missing,
  };
}

export async function checkLlmHealth(config = getLlmConfig()): Promise<LlmCallResult<string>> {
  return postChatWithRetry(
    { ...config, timeoutMs: Math.min(config.timeoutMs, 6000) },
    [
      {
        messages: [
          {
            role: "system",
            content: "你是健康检查端点。只输出 OK。",
          },
          { role: "user", content: "ping" },
        ],
        temperature: 0,
        maxTokens: 64,
        timeoutMs: Math.min(config.timeoutMs, 6000),
        allowReasoning: true,
      },
    ],
  );
}

function extractVoiceTranscript(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }
  if (Array.isArray(value)) {
    return value.map(extractVoiceTranscript).filter(Boolean).join("\n").trim();
  }
  if (!value || typeof value !== "object") {
    return "";
  }
  const record = value as Record<string, unknown>;
  for (const key of ["text", "transcript", "sentence", "result", "data", "output", "message"]) {
    const transcript = extractVoiceTranscript(record[key]);
    if (transcript) {
      return transcript;
    }
  }
  const choices = Array.isArray(record.choices) ? record.choices : [];
  for (const choice of choices) {
    const transcript = extractVoiceTranscript(choice);
    if (transcript) {
      return transcript;
    }
  }
  const segments = Array.isArray(record.segments) ? record.segments : [];
  return segments.map(extractVoiceTranscript).filter(Boolean).join("\n").trim();
}

function voiceInputDiagnostics(params: { audio: Buffer; filename: string; mimeType: string }): Record<string, unknown> {
  return {
    input_bytes: params.audio.length,
    input_filename: params.filename,
    input_mime_type: params.mimeType,
  };
}

function friendlyVoiceDecodeError(detail?: string): string {
  const suffix = detail?.trim() ? ` (${detail.trim().slice(0, 180)})` : "";
  return `录音文件解码失败，请重新录制一段更完整的语音。${suffix}`;
}

function isUpstreamVoiceDecodeError(status: number, text: string): boolean {
  return (
    status === 400 &&
    /failed to decode audio|decode audio|end of stream|invalid audio|audio file|unsupported audio|could not decode/i.test(text)
  );
}

interface PreparedAudio {
  ok: true;
  audio: Buffer;
  filename: string;
  mimeType: string;
  diagnostics: Record<string, unknown>;
}

function prepareAudioForTranscription(params: {
  audio: Buffer;
  filename: string;
  mimeType: string;
  config: VoiceConfig;
  started: number;
}): PreparedAudio | { ok: false; result: LlmCallResult<string> } {
  const inputDiagnostics = voiceInputDiagnostics(params);
  if (!params.config.transcodeWav) {
    return {
      ok: true,
      audio: params.audio,
      filename: params.filename,
      mimeType: params.mimeType,
      diagnostics: {
        ...inputDiagnostics,
        transcode_wav: false,
        prepared_bytes: params.audio.length,
        prepared_filename: params.filename,
        prepared_mime_type: params.mimeType,
      },
    };
  }

  const tempDir = mkdtempSync(path.join(tmpdir(), "openclaw-voice-"));
  try {
    const inputPath = path.join(tempDir, `input${audioExtension(params.filename, params.mimeType)}`);
    const outputPath = path.join(tempDir, "voice.wav");
    writeFileSync(inputPath, params.audio);
    const completed = spawnSync(
      "ffmpeg",
      ["-y", "-loglevel", "error", "-i", inputPath, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", outputPath],
      { encoding: "utf8", timeout: 15000 },
    );
    if (completed.status !== 0 || completed.error) {
      const detail = String(completed.stderr || completed.error?.message || "ffmpeg decode failed").trim();
      return {
        ok: false,
        result: {
          ok: false,
          error: friendlyVoiceDecodeError(detail),
          model: params.config.model,
          duration_ms: Math.round(performance.now() - params.started),
          failure_kind: "local_decode_failed",
          diagnostics: {
            ...inputDiagnostics,
            transcode_wav: true,
            ffmpeg_status: completed.status,
            ffmpeg_error: completed.error?.message ?? null,
          },
        },
      };
    }
    const audio = readFileSync(outputPath);
    if (audio.length <= 44) {
      return {
        ok: false,
        result: {
          ok: false,
          error: "录音文件解码后没有有效声音，请靠近麦克风说完整指令后再停止录音。",
          model: params.config.model,
          duration_ms: Math.round(performance.now() - params.started),
          failure_kind: "decoded_audio_empty",
          diagnostics: {
            ...inputDiagnostics,
            transcode_wav: true,
            prepared_bytes: audio.length,
            prepared_filename: "voice.wav",
            prepared_mime_type: "audio/wav",
          },
        },
      };
    }
    return {
      ok: true,
      audio,
      filename: "voice.wav",
      mimeType: "audio/wav",
      diagnostics: {
        ...inputDiagnostics,
        transcode_wav: true,
        prepared_bytes: audio.length,
        prepared_filename: "voice.wav",
        prepared_mime_type: "audio/wav",
      },
    };
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

async function transcribeAudioWithModel(params: {
  audio: Buffer;
  filename: string;
  mimeType: string;
  config: VoiceConfig;
  model: string;
  started: number;
}): Promise<LlmCallResult<string>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.config.timeoutMs);
  try {
    const form = new FormData();
    form.append("model", params.model);
    if (params.config.language) {
      form.append("language", params.config.language);
    }
    if (params.config.prompt) {
      form.append("prompt", params.config.prompt);
    }
    if (params.config.responseFormat) {
      form.append("response_format", params.config.responseFormat);
    }
    const bytes = new Uint8Array(params.audio);
    const blobPart = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    form.append("file", new Blob([blobPart], { type: params.mimeType || "audio/webm" }), params.filename || "voice.webm");
    const response = await fetch(`${params.config.baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${params.config.apiKey}`,
      },
      body: form,
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      const decodeError = isUpstreamVoiceDecodeError(response.status, text);
      return {
        ok: false,
        raw: text,
        error: decodeError ? friendlyVoiceDecodeError("语音服务无法解码当前录音文件") : `Voice HTTP ${response.status}: ${text.slice(0, 500)}`,
        model: params.model,
        duration_ms: Math.round(performance.now() - params.started),
        failure_kind: decodeError ? "upstream_decode_failed" : response.status === 401 || response.status === 403 ? "upstream_auth_failed" : `upstream_http_${response.status}`,
      };
    }
    let transcript = "";
    try {
      transcript = extractVoiceTranscript(JSON.parse(text) as unknown);
    } catch {
      transcript = text.trim();
    }
    return {
      ok: Boolean(transcript),
      value: transcript,
      raw: text,
      error: transcript ? undefined : "语音没有识别到清晰文本，请靠近麦克风说完整指令后再停止录音。",
      model: params.model,
      duration_ms: Math.round(performance.now() - params.started),
      failure_kind: transcript ? undefined : "empty_transcript",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: message,
      model: params.model,
      duration_ms: Math.round(performance.now() - params.started),
      failure_kind: /aborted|timeout/i.test(message) ? "voice_timeout" : "voice_request_failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function transcribeAudioBuffer(params: {
  audio: Buffer;
  filename: string;
  mimeType: string;
  config?: VoiceConfig;
}): Promise<LlmCallResult<string>> {
  const config = params.config ?? getVoiceConfig();
  const started = performance.now();
  if (!config.configured) {
    return {
      ok: false,
      error: `语音转写未配置：缺少 ${config.missing.join(", ")}`,
      model: config.model,
      duration_ms: Math.round(performance.now() - started),
    };
  }

  const prepared = prepareAudioForTranscription({ ...params, config, started });
  if (!prepared.ok) {
    return prepared.result;
  }

  const models = [config.model, ...config.fallbackModels].filter((model, index, list): model is string => Boolean(model) && list.indexOf(model) === index);
  let lastResult: LlmCallResult<string> | null = null;
  const attemptedModels: string[] = [];
  for (const model of models) {
    attemptedModels.push(model);
    const result = await transcribeAudioWithModel({ ...prepared, config, model, started });
    const resultWithDiagnostics = {
      ...result,
      diagnostics: {
        ...prepared.diagnostics,
        ...(result.diagnostics ?? {}),
        attempted_models: [...attemptedModels],
      },
    };
    if (result.ok && result.value) {
      return resultWithDiagnostics;
    }
    lastResult = resultWithDiagnostics;
    if (["upstream_auth_failed", "upstream_decode_failed"].includes(result.failure_kind ?? "")) {
      break;
    }
  }
  return lastResult ?? {
    ok: false,
    error: "语音没有识别到清晰文本，请靠近麦克风说完整指令后再停止录音。",
    model: config.model,
    duration_ms: Math.round(performance.now() - started),
    failure_kind: "empty_transcript",
  };
}

export function extractJsonObject(text: string): Record<string, unknown> {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const source = fenced?.[1] ?? text;
  const start = source.indexOf("{");
  const end = source.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("LLM 响应中没有 JSON 对象");
  }
  return JSON.parse(source.slice(start, end + 1)) as Record<string, unknown>;
}

function readJsonContext(root: string, file: string): Record<string, unknown> {
  try {
    return JSON.parse(readFileSync(path.join(root, file), "utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function readTextContext(root: string, file: string, maxChars: number): string {
  try {
    const text = readFileSync(path.join(root, file), "utf8");
    return text.length > maxChars ? `${text.slice(0, maxChars)}\n... clipped ${text.length - maxChars} chars` : text;
  } catch {
    return "";
  }
}

function clippedJsonContext(value: unknown, maxChars: number): string {
  const text = JSON.stringify(value, null, 2);
  return text.length > maxChars ? `${text.slice(0, maxChars)}\n... clipped ${text.length - maxChars} chars` : text;
}

function readContext(root: string): string {
  const hardware = readJsonContext(root, "config/hardware.json");
  const tools = readJsonContext(root, "openclaw/tools.catalog.json");
  const groups = Array.isArray(tools.groups) ? tools.groups : [];
  const toolSummaries = groups.flatMap((group) => {
    const groupRecord = group && typeof group === "object" ? (group as Record<string, unknown>) : {};
    const groupTools = Array.isArray(groupRecord.tools) ? groupRecord.tools : [];
    return groupTools.map((tool) => {
      const toolRecord = tool && typeof tool === "object" ? (tool as Record<string, unknown>) : {};
      return {
        id: toolRecord.id,
        description: toolRecord.description,
        inputSchema: toolRecord.inputSchema,
        returns: toolRecord.returns,
      };
    });
  });
  const sensor = hardware.sensor && typeof hardware.sensor === "object" ? (hardware.sensor as Record<string, unknown>) : {};
  const light = hardware.tricolor_light && typeof hardware.tricolor_light === "object" ? (hardware.tricolor_light as Record<string, unknown>) : {};
  const contest = hardware.contest && typeof hardware.contest === "object" ? (hardware.contest as Record<string, unknown>) : {};
  return JSON.stringify(
    {
      board: {
        model: contest.board ?? "JHB100",
        remote_host: "192.168.1.101",
        ssh_user: "root",
        gateway: "OpenClaw -> Gateway -> JHB100 -> RS485 -> sensor/light",
      },
      sensor: {
        model: sensor.model,
        protocol: sensor.protocol,
        port: "/dev/ttyUSB1",
        baud: sensor.default_baud,
        serial: sensor.serial,
        addresses: sensor.default_addresses,
        acceptance: sensor.acceptance,
      },
      tricolor_light: {
        model: light.model,
        protocol: light.protocol,
        port: "/dev/ttyUSB0",
        baud: light.default_baud,
        address: light.default_address,
        supported_colors: ["red", "yellow", "green", "off"],
        unsupported: ["blue"],
        alarm_note: "YX75R-RYG 有独立声警报/蜂鸣播放通道；单独报警声必须调用 trigger_alarm，不要只亮灯。现场默认先设置音量30和FLASH播放设备，再用 Addr 06 60 03 00 01 按物理顺序播放第1曲，停止播放用 Addr 06 00 16 00 01。",
      },
      rules: [
        "真实硬件模式必须使用 remote，不要把 sim/mock 当真实结果。",
        "读温湿度用 read_temperature_humidity。",
        "单次设灯用 set_rgb_light；闪烁 N 次用 blink_rgb_light。",
        "单独的警报声音/报警声/蜂鸣器响用 trigger_alarm，可带 duration 秒数；不要把声音请求映射成只亮灯。",
        "声光报警/红灯报警才同时使用红灯爆闪和声警报。",
        "只有出现温度阈值、超过、大于、小于、否则、联动、如果等条件判断时，才用 temperature_condition_control。",
        "温度阈值联动用 temperature_condition_control，默认 true_actions 为红灯+警报，false_actions 为绿灯。",
        "蓝灯不存在，必须用 answer_hardware_question 如实说明不支持。",
      ],
      tools: toolSummaries,
    },
    null,
    2,
  );
}

function readDocsContext(root: string): string {
  const docs = [
    ["README.md", 5000],
    ["skills/industrial-control-board/SKILL.md", 5000],
    ["openclaw/agent.manifest.json", 3000],
  ]
    .map(([file, maxChars]) => {
      const text = readTextContext(root, String(file), Number(maxChars));
      return text ? `# ${file}\n${text}` : "";
    })
    .filter(Boolean);
  return docs.join("\n\n");
}

export async function answerOpenClawQuestion(params: {
  config?: LlmConfig;
  root: string;
  instruction: string;
  hardware: string;
}): Promise<LlmCallResult<string>> {
  const config = params.config ?? getLlmConfig();
  const system = [
    "你是 OpenClaw 工控板 Agent。你直接面向用户回答 OpenClaw 工控板系统的使用、硬件、能力、演示和排障问题。",
    "当前请求是问答/教学/能力说明，不要声称已经执行硬件动作，不要编造传感器实时数值。",
    "如果用户问怎么使用系统，要给出可直接在 Web Chat 输入的自然语言指令示例，并说明执行结果会显示在对话窗口和证据区域。",
    "如果用户问硬件能力，必须基于真实项目资料回答：JHB100、WS105/WS115 温湿度传感器、YX75R-RYG 红黄绿三色声光报警器、RS485/Modbus。当前三色灯不支持蓝灯，不要说支持。",
    "回复中文，第一句话先给结论，然后给简洁步骤。控制在 260 个中文字以内。",
    readContext(params.root),
    `System Prompt 摘要：\n${readTextContext(params.root, "openclaw/system-prompt.md", 2200)}`,
    `Skill 摘要：\n${readTextContext(params.root, "skills/industrial-control-board/SKILL.md", 1800)}`,
  ].join("\n\n");
  return postChatWithRetry(
    { ...config, timeoutMs: Math.min(config.timeoutMs, 9000) },
    [
      {
        messages: [
          { role: "system", content: system },
          { role: "user", content: `硬件模式：${params.hardware}\n用户问题：${params.instruction}` },
        ],
        temperature: 0.1,
        maxTokens: 700,
        allowReasoning: true,
      },
      {
        messages: [
          {
            role: "system",
            content: "你是 OpenClaw 工控板 Agent。直接用中文回答用户如何使用系统；不要输出 JSON；不要说已执行硬件。",
          },
          { role: "user", content: params.instruction },
        ],
        temperature: 0,
        maxTokens: 520,
        allowReasoning: true,
      },
    ],
  );
}

function normalizeToolPlan(value: Record<string, unknown>): LlmToolPlan {
  const intent = String(value.intent || "answer") as LlmToolPlan["intent"];
  const toolName = String(value.tool_name || "answer_hardware_question") as PlannedToolName;
  const args = value.tool_args && typeof value.tool_args === "object" && !Array.isArray(value.tool_args)
    ? (value.tool_args as Record<string, unknown>)
    : {};
  const plan = Array.isArray(value.plan) ? value.plan.map(String).filter(Boolean) : [];
  return {
    intent,
    tool_name: toolName,
    tool_args: args,
    natural_language_intent: String(value.natural_language_intent || ""),
    plan,
    requires_tool: value.requires_tool !== false,
    response_hint: typeof value.response_hint === "string" ? value.response_hint : undefined,
  };
}

export async function answerGeneralChatWithLlm(params: {
  config?: LlmConfig;
  root: string;
  instruction: string;
  hardware: string;
  knowledgeResult?: unknown;
}): Promise<LlmCallResult<string>> {
  const config = params.config ?? getLlmConfig();
  const system = [
    "你是 OpenClaw 工控板 Agent，直接面向 Web Chat 用户回答问题。",
    "用户没有明确要求读取传感器、控制灯光、触发警报或执行联动时，不要规划工具、不要声称已经执行硬件。",
    "你可以基于系统上下文、硬件配置、工具目录和项目文档解释系统如何使用、能力边界、硬件连接、演示流程和排障建议。",
    "如果提供了“知识库检索结果”，必须像知识库问答一样优先基于该结果回答，并覆盖匹配到的硬件、工具、附件资料和能力边界；不要只复述用户的问题。",
    "如果知识库检索结果里有 answer_sections，请按这些 section 组织回答；如果没有，再用 capability_summary 和 matched_groups/matched_tools 回答。",
    "用户要求详细介绍能力时，至少说明：可执行硬件动作、可检索资料、工作模式、证据记录、常用示例和明确限制。",
    "如果用户的问题包含硬件限制，必须如实说明：三色灯只支持 red/yellow/green/off，不支持 blue；sim/mock 不等于真实硬件。",
    "直接输出自然中文回复，不要输出 JSON、tool_name、字段清单、内部标签或内部推理。",
    "回答要实用、清晰，必要时给步骤；普通问题不要超过 500 个中文字，详细介绍类问题不要超过 900 个中文字。",
    `当前选择的硬件模式：${params.hardware}`,
    params.knowledgeResult ? `知识库检索结果：\n${clippedJsonContext(params.knowledgeResult, 6500)}` : "",
    "硬件与工具上下文：",
    readContext(params.root),
    "项目文档摘要：",
    readDocsContext(params.root),
  ].join("\n\n");
  return postChatWithRetry(
    { ...config, timeoutMs: Math.min(config.timeoutMs, 10000) },
    [
      {
        messages: [
          { role: "system", content: system },
          { role: "user", content: params.instruction },
        ],
        temperature: 0.2,
        maxTokens: 900,
        allowReasoning: true,
      },
      {
        messages: [
          {
            role: "system",
            content: "你是 OpenClaw 工控板 Agent。直接回答用户问题，不执行硬件，不输出 JSON；有知识库检索结果时必须据此回答。",
          },
          {
            role: "user",
            content: params.knowledgeResult
              ? `用户问题：${params.instruction}\n\n知识库检索结果：\n${clippedJsonContext(params.knowledgeResult, 4500)}`
              : params.instruction,
          },
        ],
        temperature: 0,
        maxTokens: 600,
      },
    ],
  );
}

export async function planWithLlm(params: {
  config?: LlmConfig;
  root: string;
  instruction: string;
  hardware: string;
}): Promise<LlmCallResult<LlmToolPlan>> {
  const config = params.config ?? getLlmConfig();
  const system = [
    "你是 OpenClaw 工控板 Agent 的 planner。你必须把用户自然语言解析为一个工具调用计划。",
    "只输出 JSON，不要输出 Markdown，不要编造硬件执行结果。",
    "当前三色灯只支持 red/yellow/green/off，不支持 blue；用户要求蓝灯时必须规划为 answer_hardware_question，并说明不支持。",
    "可用工具名：read_temperature_humidity, set_rgb_light, blink_rgb_light, trigger_alarm, temperature_condition_control, board_doctor, serial_doctor, export_dialogue_history, hardware_knowledge_lookup, open_attachment_resource, answer_hardware_question。",
    "输出 JSON 字段：intent, tool_name, tool_args, natural_language_intent, plan, requires_tool, response_hint。",
    readContext(params.root),
  ].join("\n\n");
  const user = JSON.stringify({
    instruction: params.instruction,
    selected_hardware_mode: params.hardware,
    required_output: {
      intent: "read|light|link|status|resource|answer",
      tool_name: "one available tool name",
      tool_args: "object",
      natural_language_intent: "Chinese summary",
      plan: ["short Chinese steps"],
      requires_tool: true,
      response_hint: "optional Chinese hint",
    },
  });
  const fastPlannerSystem = [
    "你是 OpenClaw 工控板 Agent planner。只输出 JSON，不要 Markdown，不要解释。",
    "字段固定：intent, tool_name, tool_args, natural_language_intent, plan, requires_tool, response_hint。",
    "工具选择：读温湿度=>read_temperature_humidity；红/黄/绿/关灯=>set_rgb_light；闪烁N次=>blink_rgb_light；单独警报声音/蜂鸣器响=>trigger_alarm；声光报警也用 trigger_alarm 但 sound_only=false；温度阈值/超过/大于/小于/否则/联动=>temperature_condition_control；硬件问答=>answer_hardware_question。",
    "tool_args：设灯 {color:red|yellow|green|off}；闪烁 {color:red|yellow|green,times:number}；单独警报 {duration:number,sound_only:true}；声光报警 {duration:number,sound_only:false}；联动 {operator:\">\",threshold:number,true_actions:[\"set_light_red\",\"trigger_alarm\"],false_actions:[\"set_light_green\"]}。",
    "单独警报例子：让警报声响起1s => {\"intent\":\"light\",\"tool_name\":\"trigger_alarm\",\"tool_args\":{\"duration\":1,\"sound_only\":true},\"natural_language_intent\":\"触发独立警报声音 1 秒\",\"plan\":[\"调用独立声警报工具\"],\"requires_tool\":true,\"response_hint\":\"\"}。",
    "联动例子：温度超过25°C时三色灯变红并触发警报，否则变绿 => {\"intent\":\"link\",\"tool_name\":\"temperature_condition_control\",\"tool_args\":{\"operator\":\">\",\"threshold\":25,\"true_actions\":[\"set_light_red\",\"trigger_alarm\"],\"false_actions\":[\"set_light_green\"]},\"natural_language_intent\":\"温度阈值联动\",\"plan\":[\"读取温度\",\"判断阈值\",\"执行灯光和警报\"],\"requires_tool\":true}。",
    "当前三色灯只支持 red/yellow/green/off，不支持 blue；蓝灯问题 requires_tool=false 并如实说明。",
  ].join("\n");
  const fastPlannerUser = `用户指令：${params.instruction}\n硬件模式：${params.hardware}`;
  const thresholdMatch = params.instruction.match(/(-?\d+(?:\.\d+)?)\s*(?:°?\s*[cC]|度|℃)?/);
  const durationMatch = params.instruction.match(/(\d+(?:\.\d+)?)\s*(?:秒|s|sec|second)/i);
  const alarmSpecificAttempts =
    /报警|警报|声光|蜂鸣|响|alarm/i.test(params.instruction) && !/阈值|超过|大于|小于|否则|联动|如果/.test(params.instruction)
      ? [
          {
            messages: [
              { role: "system" as const, content: "你是工具规划器。只输出 JSON，不要解释。" },
              {
                role: "user" as const,
                content: [
                  `指令：${params.instruction}`,
                  "这是单独触发警报的指令，不是温度条件联动。",
                  "必须使用 tool_name=trigger_alarm，intent=light。",
                  `duration=${durationMatch?.[1] ?? "1"}。`,
                  "输出字段 intent, tool_name, tool_args, natural_language_intent, plan, requires_tool, response_hint。",
                  "response_hint 必须说明这是独立声警报/蜂鸣器播放，不是灯光闪烁。",
                ].join("\n"),
              },
            ],
            temperature: 0,
            maxTokens: 260,
            timeoutMs: Math.min(config.timeoutMs, 10000),
            allowReasoning: true,
          },
        ]
      : [];
  const linkSpecificAttempts = /阈值|超过|大于|小于|否则|联动|如果/.test(params.instruction)
    ? [
        {
          messages: [
            { role: "system" as const, content: "你是工具规划器。只输出 JSON，不要解释。" },
            {
              role: "user" as const,
              content: [
                `指令：${params.instruction}`,
                "必须使用 tool_name=temperature_condition_control。",
                `threshold=${thresholdMatch?.[1] ?? "25"}，operator=>。`,
                "true_actions 必须是 [\"set_light_red\",\"trigger_alarm\"]，false_actions 必须是 [\"set_light_green\"]。",
                "输出字段 intent, tool_name, tool_args, natural_language_intent, plan, requires_tool, response_hint。",
                "plan 最多 2 条短句；response_hint 必须是空字符串，避免长文本。",
              ].join("\n"),
            },
          ],
          temperature: 0,
          maxTokens: 420,
          timeoutMs: Math.min(config.timeoutMs, 10000),
          allowReasoning: true,
        },
      ]
    : [];
  const shortTimeoutMs = Math.min(config.timeoutMs, 9000);
  const response = await postChatWithRetry(config, [
    ...alarmSpecificAttempts,
    ...linkSpecificAttempts,
    {
      messages: [
        { role: "system", content: fastPlannerSystem },
        { role: "user", content: fastPlannerUser },
      ],
      temperature: 0,
      maxTokens: 260,
      timeoutMs: Math.min(config.timeoutMs, 10000),
      allowReasoning: true,
    },
    {
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0,
      maxTokens: 420,
      timeoutMs: shortTimeoutMs,
      allowReasoning: true,
    },
  ]);
  if (!response.ok || !response.value) {
    return { ok: false, error: response.error, raw: response.raw, model: response.model, duration_ms: response.duration_ms };
  }
  try {
    return {
      ok: true,
      value: normalizeToolPlan(extractJsonObject(response.value)),
      raw: response.value,
      model: response.model,
      duration_ms: response.duration_ms,
    };
  } catch (error) {
    const parseError = error instanceof Error ? error.message : String(error);
    const repair = await postChat(
      { ...config, timeoutMs: Math.min(config.timeoutMs, 9000) },
      [
        {
          role: "system",
          content: "你是 JSON 修复器。只输出一个严格合法 JSON 对象，不要 Markdown，不要解释。",
        },
        {
          role: "user",
          content: [
            `用户指令：${params.instruction}`,
            `硬件模式：${params.hardware}`,
            `上一次 planner 输出解析失败：${parseError}`,
            `上一次输出：${response.value.slice(0, 2000)}`,
            "请重新输出字段：intent, tool_name, tool_args, natural_language_intent, plan, requires_tool, response_hint。",
          ].join("\n"),
        },
      ],
      0,
      260,
      { allowReasoning: true },
    );
    if (repair.ok && repair.value) {
      try {
        return {
          ok: true,
          value: normalizeToolPlan(extractJsonObject(repair.value)),
          raw: repair.value,
          model: repair.model,
          duration_ms: response.duration_ms + repair.duration_ms,
        };
      } catch (repairError) {
        return {
          ok: false,
          raw: repair.value,
          model: repair.model ?? response.model,
          error: `${parseError}；repair: ${repairError instanceof Error ? repairError.message : String(repairError)}`,
          duration_ms: response.duration_ms + repair.duration_ms,
        };
      }
    }
    return {
      ok: false,
      raw: response.value,
      model: repair.model ?? response.model,
      error: `${parseError}；repair: ${repair.error ?? "LLM repair failed"}`,
      duration_ms: response.duration_ms + repair.duration_ms,
    };
  }
}

export async function answerWithLlm(params: {
  config?: LlmConfig;
  root: string;
  instruction: string;
  plan: LlmToolPlan;
  toolResult: unknown;
  deterministicSummary: string;
}): Promise<LlmCallResult<string>> {
  const config = params.config ?? getLlmConfig();
  const system = [
    "你是 OpenClaw 工控板 Agent。你必须基于工具真实结果回复用户。",
    "不要编造不存在的硬件状态。工具失败就如实说明。mock/sim 模式必须明确标注。",
    "直接输出给用户看的最终中文回复，不要复述系统要求、输入 JSON、字段清单或你的推理过程。",
    "回复要适合比赛演示：清晰、简洁、可追溯。控制在 160 个中文字以内。",
    "必须覆盖：理解到的意图、实际动作、执行结果、硬件状态、耗时。不要输出 JSON。",
    "当工具结果是 alarm，或 sound/buzzer 为 true 时，duration_sec 才是警报持续秒数；不要把 count、frame_count 或响应帧数量说成闪烁次数。",
  ].join("\n\n");
  const user = JSON.stringify({
    instruction: params.instruction,
    agent_decision: params.plan,
    tool_result: params.toolResult,
    fallback_summary_if_needed: params.deterministicSummary,
  });
  return postChatWithRetry(
    { ...config, timeoutMs: Math.min(config.timeoutMs, 20000) },
    [
      {
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.1,
        maxTokens: 520,
      },
      {
        messages: [
          {
            role: "system",
            content: "直接给用户输出中文执行结果，必须基于工具真实结果；不要解释输入，不要输出 JSON。",
          },
          {
            role: "user",
            content: `用户指令：${params.instruction}\n工具：${params.plan.tool_name}\n真实结果：${JSON.stringify(params.toolResult)}\n兜底摘要：${params.deterministicSummary}`,
          },
        ],
        temperature: 0,
        maxTokens: 360,
      },
    ],
  );
}
