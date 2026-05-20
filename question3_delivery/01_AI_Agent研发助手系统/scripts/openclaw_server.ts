import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, createReadStream, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";

import {
  answerGeneralChatWithLlm,
  answerWithLlm,
  checkLlmHealth,
  getLlmConfig,
  getVoiceConfig,
  publicLlmStatus,
  transcribeAudioBuffer,
} from "./llm_client";
import { hardwareKnowledgeLookup } from "./openclaw_tools";

type JsonRecord = Record<string, unknown>;

export interface ServerArgs {
  port: number;
  hardware: string;
}

interface DialogueEntry {
  time?: string;
  instruction?: string;
  stage?: string;
  payload?: JsonRecord;
}

interface LightState {
  light?: string;
  mode?: string;
  count?: number;
  alarm?: string;
  isMock?: boolean;
  time?: string;
  action?: string;
}

interface WebSession {
  session_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  hardware: string;
  message_count: number;
}

interface WebMessage {
  id: string;
  role: "user" | "agent" | "system";
  text: string;
  createdAt: string;
  response?: JsonRecord;
  error?: string;
}

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".rar": "application/vnd.rar",
  ".ico": "image/x-icon",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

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
const LOG_PATH = path.join(ROOT, "logs", "dialogue.jsonl");
const SESSION_LOG_PATH = path.join(ROOT, "logs", "web_sessions.jsonl");
const VOICE_LOG_PATH = path.join(ROOT, "logs", "voice_transcribe.jsonl");
const UI_DIST_CANDIDATES = [
  path.join(ROOT, "vendor", "openclaw", "dist", "control-ui"),
  path.join(ROOT, "vendor", "openclaw", "ui", "dist", "control-ui"),
  path.join(ROOT, "vendor", "openclaw", "ui", "dist"),
];

function dialogueLogPath(): string {
  return process.env.OPENCLAW_DIALOGUE_LOG ? path.resolve(process.env.OPENCLAW_DIALOGUE_LOG) : LOG_PATH;
}

function sessionLogPath(): string {
  return process.env.OPENCLAW_SESSION_LOG ? path.resolve(process.env.OPENCLAW_SESSION_LOG) : SESSION_LOG_PATH;
}

function voiceLogPath(): string {
  return process.env.OPENCLAW_VOICE_LOG ? path.resolve(process.env.OPENCLAW_VOICE_LOG) : VOICE_LOG_PATH;
}

function appendVoiceTranscribeLog(event: JsonRecord): void {
  const logPath = voiceLogPath();
  mkdirSync(path.dirname(logPath), { recursive: true });
  appendFileSync(logPath, `${JSON.stringify({ time: new Date().toISOString(), ...event })}\n`);
}

function parseArgs(argv: string[]): ServerArgs {
  const args = { port: 8787, hardware: "auto" };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--port") {
      args.port = Number(argv[++index] ?? args.port);
    } else if (argv[index] === "--hardware") {
      args.hardware = argv[++index] ?? args.hardware;
    }
  }
  return args;
}

function collectBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function collectBuffer(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
  });
  res.end(body);
}

function sendText(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "content-length": Buffer.byteLength(text),
  });
  res.end(text);
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function readTextFile(filePath: string, fallback = ""): string {
  try {
    return readFileSync(filePath, "utf8");
  } catch {
    return fallback;
  }
}

function clipText(input: string, maxChars: number): string {
  if (input.length <= maxChars) {
    return input;
  }
  return `${input.slice(0, maxChars)}\n... clipped ${input.length - maxChars} chars`;
}

function lastJsonLine(stdout: string): JsonRecord {
  const lines = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      return JSON.parse(lines[index]) as JsonRecord;
    } catch {
      // Keep looking for the final JSON line emitted by the agent.
    }
  }
  return { ok: false, raw_stdout: stdout };
}

function readDialogue(limit = 80): DialogueEntry[] {
  const raw = readTextFile(dialogueLogPath());
  if (!raw.trim()) {
    return [];
  }
  return raw
    .trim()
    .split(/\r?\n/)
    .slice(-limit)
    .map((line) => {
      try {
        return JSON.parse(line) as DialogueEntry;
      } catch {
        return { time: new Date(0).toISOString(), stage: "parse_failed", payload: { raw_line: line } };
      }
    });
}

function sessionWelcomeMessage(createdAt = new Date().toISOString()): WebMessage {
  return {
    id: "welcome",
    role: "system",
    text: "OpenClaw 工控板 Agent 控制台已加载。Chat 会直接理解问题；明确硬件指令会调用 OpenClaw 工具，并把真实工具结果回传生成最终回复。",
    createdAt,
  };
}

function appendSessionEvent(event: JsonRecord): void {
  const logPath = sessionLogPath();
  mkdirSync(path.dirname(logPath), { recursive: true });
  appendFileSync(logPath, `${JSON.stringify({ time: new Date().toISOString(), ...event })}\n`);
}

function readSessionEvents(): JsonRecord[] {
  const raw = readTextFile(sessionLogPath());
  if (!raw.trim()) {
    return [];
  }
  return raw
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      try {
        return JSON.parse(line) as JsonRecord;
      } catch {
        return { type: "parse_failed", raw_line: line };
      }
    });
}

function sessionTitleFromInstruction(instruction: string): string {
  const normalized = instruction.replace(/\s+/g, " ").trim();
  return normalized.length > 24 ? `${normalized.slice(0, 24)}...` : normalized || "新对话";
}

function compactTitle(text: string, maxChars = 18): string {
  const normalized = text
    .replace(/\s+/g, " ")
    .replace(/[。！？!?，,；;：:]+$/g, "")
    .trim();
  return normalized.length > maxChars ? `${normalized.slice(0, maxChars)}...` : normalized || "新对话";
}

function titleFromConversation(messagesForSession: WebMessage[], fallbackTitle: string): string {
  const userTexts = messagesForSession
    .filter((message) => message.role === "user")
    .map((message) => message.text.trim())
    .filter(Boolean);
  const lastMeaningful =
    [...userTexts].reverse().find((text) => !/^(你好|您好|hi|hello|在吗|ok|好的|谢谢)$/i.test(text)) ?? userTexts.at(-1) ?? "";
  const source = lastMeaningful || fallbackTitle;
  if (!source || source === "新对话" || source === "恢复的对话") {
    return "新对话";
  }

  const conversationText = userTexts.join(" ");
  const hasHelp = /怎么使用|如何使用|教我|使用说明|快速开始|整个系统/.test(conversationText);
  const hasRead = /温湿度|温度|湿度|传感器数据|读取/.test(conversationText);
  const hasLight = /三色灯|红灯|绿灯|黄灯|灯|闪烁|闪|关灯|关闭|熄灭|red|green|yellow|off/i.test(conversationText);
  const hasAlarm = /警报|报警|声光|蜂鸣|alarm/i.test(conversationText);
  const hasLink = /超过|大于|小于|低于|否则|阈值|联动|如果/.test(conversationText);
  const hasResource = /接线图|接线|JHB100|中原一号|资料|附件|手册/i.test(conversationText);
  const hasMultipleTopics = userTexts.length > 1;
  if (hasMultipleTopics) {
    if (hasLink && (hasRead || hasLight || hasAlarm)) {
      return "工控板联动验收";
    }
    if (hasRead && hasLight && hasAlarm) {
      return "温湿度与警报控制";
    }
    if (hasRead && hasLight) {
      return "温湿度与灯控";
    }
    if (hasLight && hasAlarm) {
      return "三色灯警报控制";
    }
    if (hasHelp && (hasRead || hasLight || hasResource)) {
      return "系统使用与硬件控制";
    }
    if (hasResource && hasHelp) {
      return "硬件资料与使用说明";
    }
  }

  const lowered = source.toLowerCase();
  const duration = source.match(/(\d+(?:\.\d+)?)\s*(秒|s|sec|second)/i)?.[1];
  const times = source.match(/(\d+)\s*(次|遍|times?)/i)?.[1];
  const threshold = source.match(/(-?\d+(?:\.\d+)?)\s*(?:°?\s*[cC]|℃|度)?/)?.[1];

  if (/怎么使用|如何使用|教我|使用说明|快速开始|整个系统/.test(source)) {
    return "系统使用说明";
  }
  if (/硬件模块|有哪些硬件|控制板.*硬件|介绍.*控制板/.test(source)) {
    return "硬件模块介绍";
  }
  if (/接线图|接线|JHB100|中原一号/i.test(source)) {
    return /接线/.test(source) ? "JHB100 接线资料" : "JHB100 硬件资料";
  }
  if (/串口|诊断|自检|doctor|status/i.test(source)) {
    return /串口/.test(source) ? "串口诊断" : "板卡状态诊断";
  }
  if (/超过|大于|小于|低于|否则|阈值|联动|如果/.test(source)) {
    return threshold ? `温度${/小于|低于/.test(source) ? "低于" : "超过"} ${threshold}°C 联动` : "温度阈值联动";
  }
  if (/温湿度|传感器数据/.test(source)) {
    return "读取温湿度";
  }
  if (/湿度/.test(source) && !/温度|温湿度/.test(source)) {
    return "查询当前湿度";
  }
  if (/温度|多少度|几度/.test(source) && !/湿度|温湿度/.test(source)) {
    return "查询当前温度";
  }
  if (/警报|报警|声光|蜂鸣|alarm/i.test(source)) {
    if (/声音|声响|蜂鸣|蜂鸣器|警报声|报警声|响/i.test(source) && !/三色灯|红灯|绿灯|黄灯|灯|红|绿|黄|声光/i.test(source)) {
      return duration ? `警报声音 ${duration} 秒` : "警报声音";
    }
    return duration ? `红灯报警 ${duration} 秒` : "红灯报警";
  }
  if (/关闭|关灯|熄灭|off/i.test(source)) {
    return "关闭三色灯";
  }
  if (/闪烁|闪|blink/i.test(source)) {
    const color = /绿|green/i.test(source) ? "绿灯" : /黄|yellow/i.test(source) ? "黄灯" : "红灯";
    return times ? `${color}闪烁 ${times} 次` : `${color}闪烁`;
  }
  if (/三色灯|红灯|绿灯|黄灯|灯|red|green|yellow/i.test(source)) {
    if (/绿|green/i.test(source)) {
      return "三色灯变绿";
    }
    if (/黄|yellow/i.test(source)) {
      return "三色灯变黄";
    }
    if (/红|red/i.test(source)) {
      return "三色灯变红";
    }
    return "三色灯控制";
  }
  if (/openclaw/i.test(lowered)) {
    return compactTitle(source, 22);
  }
  return compactTitle(source);
}

function normalizeSessionId(sessionId: string | undefined): string | undefined {
  const normalized = sessionId?.trim();
  return normalized && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(normalized) ? normalized : undefined;
}

function readWebSessionDb(): { sessions: WebSession[]; messages: Record<string, WebMessage[]> } {
  const sessions = new Map<string, WebSession>();
  const messages: Record<string, WebMessage[]> = {};
  for (const event of readSessionEvents()) {
    const type = String(event.type ?? "");
    const sessionId = String(event.session_id ?? "");
    if (!sessionId) {
      continue;
    }
    if (type === "session_created") {
      const createdAt = String(event.created_at ?? event.time ?? new Date().toISOString());
      sessions.set(sessionId, {
        session_id: sessionId,
        title: String(event.title ?? "新对话"),
        created_at: createdAt,
        updated_at: String(event.updated_at ?? createdAt),
        hardware: String(event.hardware ?? "auto"),
        message_count: 0,
      });
      messages[sessionId] = messages[sessionId] ?? [sessionWelcomeMessage(createdAt)];
    } else if (type === "message") {
      const message = asRecord(event.message) as Partial<WebMessage>;
      const role = message.role === "user" || message.role === "agent" || message.role === "system" ? message.role : "system";
      const createdAt = String(message.createdAt ?? event.time ?? new Date().toISOString());
      const normalizedMessage: WebMessage = {
        id: String(message.id ?? randomUUID()),
        role,
        text: String(message.text ?? ""),
        createdAt,
        response: message.response && typeof message.response === "object" ? (message.response as JsonRecord) : undefined,
        error: typeof message.error === "string" ? message.error : undefined,
      };
      if (!sessions.has(sessionId)) {
        sessions.set(sessionId, {
          session_id: sessionId,
          title: normalizedMessage.role === "user" ? sessionTitleFromInstruction(normalizedMessage.text) : "恢复的对话",
          created_at: createdAt,
          updated_at: createdAt,
          hardware: String(event.hardware ?? "auto"),
          message_count: 0,
        });
      }
      messages[sessionId] = messages[sessionId] ?? [sessionWelcomeMessage(createdAt)];
      messages[sessionId].push(normalizedMessage);
      const session = sessions.get(sessionId);
      if (session) {
        session.updated_at = createdAt;
        session.message_count = Math.max(0, messages[sessionId].filter((item) => item.role !== "system").length);
        if (normalizedMessage.role === "user" && (session.title === "新对话" || session.title === "恢复的对话")) {
          session.title = sessionTitleFromInstruction(normalizedMessage.text);
        }
        if (typeof event.hardware === "string") {
          session.hardware = event.hardware;
        }
      }
    }
  }
  const summarizedSessions = [...sessions.values()].map((session) => {
    const sessionMessages = messages[session.session_id] ?? [];
    const nonSystemCount = sessionMessages.filter((item) => item.role !== "system").length;
    return {
      ...session,
      title: nonSystemCount > 0 ? titleFromConversation(sessionMessages, session.title) : session.title,
      message_count: nonSystemCount,
    };
  });
  return {
    sessions: summarizedSessions.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)),
    messages,
  };
}

function createWebSession(hardware: string, title = "新对话", sessionId?: string): WebSession {
  const now = new Date().toISOString();
  const session: WebSession = {
    session_id: normalizeSessionId(sessionId) ?? `sess_${Date.now()}_${randomUUID().slice(0, 8)}`,
    title,
    created_at: now,
    updated_at: now,
    hardware,
    message_count: 0,
  };
  appendSessionEvent({ type: "session_created", ...session });
  return session;
}

function getOrCreateWebSession(sessionId: string | undefined, hardware: string): WebSession {
  const db = readWebSessionDb();
  const normalizedSessionId = normalizeSessionId(sessionId);
  if (normalizedSessionId) {
    const existing = db.sessions.find((session) => session.session_id === normalizedSessionId);
    if (existing) {
      return existing;
    }
    return createWebSession(hardware, "新对话", normalizedSessionId);
  }
  return db.sessions[0] ?? createWebSession(hardware);
}

function sessionPayload(sessionId: string | undefined, hardware: string): JsonRecord {
  const session = getOrCreateWebSession(sessionId, hardware);
  const db = readWebSessionDb();
  return {
    ok: true,
    session_id: session.session_id,
    current_session_id: session.session_id,
    session,
    current: session,
    sessions: db.sessions,
    messages: db.messages[session.session_id] ?? [sessionWelcomeMessage(session.created_at)],
    storage: {
      type: "jsonl",
      path: sessionLogPath(),
    },
  };
}

function appendWebMessage(sessionId: string, hardware: string, message: WebMessage): void {
  appendSessionEvent({
    type: "message",
    session_id: sessionId,
    hardware,
    message,
  });
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function normalizeLight(value: unknown): string | undefined {
  const light = String(value ?? "").toLowerCase();
  return light === "red" || light === "yellow" || light === "green" || light === "off" ? light : undefined;
}

function getTaskOutputFromPayload(payload: JsonRecord): JsonRecord {
  return asRecord(asRecord(payload.result).task_output);
}

function getTaskOutputFromEntry(entry: DialogueEntry | undefined): JsonRecord {
  return asRecord(asRecord(entry?.payload).task_output);
}

function latestExecution(entries: DialogueEntry[]): DialogueEntry | undefined {
  return [...entries].reverse().find((entry) => entry.stage === "execution_result");
}

function latestTimeline(entries: DialogueEntry[]): DialogueEntry[] {
  const lastIndex = entries.map((entry) => entry.stage).lastIndexOf("execution_result");
  if (lastIndex < 0) {
    return [];
  }
  const instruction = entries[lastIndex]?.instruction;
  let start = lastIndex;
  for (let index = lastIndex; index >= 0; index -= 1) {
    if (entries[index]?.instruction !== instruction) {
      break;
    }
    start = index;
    if (entries[index]?.stage === "instruction_received") {
      break;
    }
  }
  return entries.slice(start, lastIndex + 1);
}

function isMockOutput(taskOutput: JsonRecord, hardware?: unknown): boolean {
  return taskOutput.port === "SIM" || taskOutput.sensor_port === "SIM" || taskOutput.light_port === "SIM" || hardware === "sim";
}

function latestSensorReading(entries: DialogueEntry[]): { temperature?: number; humidity?: number; isMock?: boolean; time?: string } {
  for (const entry of [...entries].reverse()) {
    if (entry.stage !== "execution_result") {
      continue;
    }
    const taskOutput = getTaskOutputFromEntry(entry);
    const sensor = asRecord(taskOutput.sensor);
    const temperature = asNumber(taskOutput.temperature_c) ?? asNumber(sensor.temperature_c);
    const humidity = asNumber(taskOutput.humidity_rh) ?? asNumber(sensor.humidity_rh);
    if (temperature !== null || humidity !== null) {
      return {
        temperature: temperature ?? undefined,
        humidity: humidity ?? undefined,
        isMock: isMockOutput(taskOutput),
        time: entry.time,
      };
    }
  }
  return {};
}

function lightStateFromTaskOutput(taskOutput: JsonRecord, time?: string): LightState | null {
  const lightResult = asRecord(taskOutput.light_result);
  const light = normalizeLight(taskOutput.light) ?? normalizeLight(lightResult.light);
  if (!light) {
    return null;
  }
  const mode = typeof taskOutput.mode === "string" ? taskOutput.mode : typeof lightResult.mode === "string" ? lightResult.mode : undefined;
  const count = asNumber(taskOutput.count) ?? asNumber(lightResult.count) ?? undefined;
  return {
    light,
    mode,
    count,
    alarm: taskOutput.alarm === true ? "triggered" : "idle",
    isMock: isMockOutput(taskOutput),
    time,
    action: typeof taskOutput.action === "string" ? taskOutput.action : undefined,
  };
}

function latestLightState(entries: DialogueEntry[]): LightState {
  for (const entry of [...entries].reverse()) {
    if (entry.stage !== "execution_result") {
      continue;
    }
    const payload = asRecord(entry.payload);
    if (payload.ok === false) {
      continue;
    }
    const state = lightStateFromTaskOutput(getTaskOutputFromEntry(entry), entry.time);
    if (state) {
      return state;
    }
  }
  return {};
}

function summarizeAction(taskOutput: JsonRecord): string {
  const action = typeof taskOutput.action === "string" ? taskOutput.action : "";
  if (action === "read") {
    return "读取温湿度";
  }
  if (action === "light") {
    const light = typeof taskOutput.light === "string" ? taskOutput.light : "unknown";
    const mode = typeof taskOutput.mode === "string" ? taskOutput.mode : "steady";
    const count = asNumber(taskOutput.count);
    return mode === "blink" || mode === "flash" ? `${light} ${mode} ${count ?? ""} 次`.trim() : `三色灯 ${light}`;
  }
  if (action === "alarm") {
    const duration = asNumber(taskOutput.duration_sec);
    return `独立警报声音${duration ? ` ${duration} 秒` : ""}`;
  }
  if (action === "link") {
    return "温度阈值联动";
  }
  if (action === "resource_lookup") {
    return "OpenClaw 附件/工具检索";
  }
  return action || "Agent 执行";
}

function buildSummary(instruction: string, payload: JsonRecord, fallbackDurationMs: number): string {
  const taskOutput = getTaskOutputFromPayload(payload);
  const ok = payload.ok === true;
  const elapsedSec = asNumber(asRecord(payload.result).elapsed_sec);
  const duration = elapsedSec === null ? fallbackDurationMs / 1000 : elapsedSec;
  if (!ok) {
    const reason = String(asRecord(payload.result).stderr ?? payload.error ?? "未知错误");
    return `我理解你的指令是：${instruction}\n\n执行失败：${reason || "硬件或 Agent 返回失败"}\n执行耗时：${duration.toFixed(2)} 秒`;
  }

  const action = typeof taskOutput.action === "string" ? taskOutput.action : "";
  if (action === "read") {
    return [
      `我理解你的指令是：读取当前温湿度。`,
      "",
      `当前温度：${taskOutput.temperature_c ?? "--"}°C`,
      `当前湿度：${taskOutput.humidity_rh ?? "--"}%RH`,
      `状态：读取成功${isMockOutput(taskOutput, payload.hardware) ? "（sim/mock）" : ""}`,
      `执行耗时：${duration.toFixed(2)} 秒`,
    ].join("\n");
  }
  if (action === "light") {
    const mode = String(taskOutput.mode ?? "steady");
    const count = taskOutput.count ?? "";
    const light = String(taskOutput.light ?? "unknown");
    const colorText = light === "unknown" ? "未知颜色" : `${zhColor(light)}灯`;
    const verb =
      mode === "flash"
        ? `${colorText}报警/快速闪烁 ${count} 次`
        : mode === "blink"
          ? `${colorText}闪烁 ${count} 次`
          : light === "off"
            ? "关闭三色灯"
            : `三色灯变${zhColor(light)}`;
    return [`我理解你的指令是：控制三色灯。`, "", `已执行：${verb}`, "状态：成功", `执行耗时：${duration.toFixed(2)} 秒`].join("\n");
  }
  if (action === "alarm" || taskOutput.sound === true || taskOutput.buzzer === true) {
    const seconds = taskOutput.duration_sec ?? "";
    const soundOnly = taskOutput.sound_only === true;
    const lightText = soundOnly ? "警灯保持不亮" : `同步${zhColor(taskOutput.light)}灯${taskOutput.mode === "flash" ? "爆闪" : ""}`;
    return [
      `我理解你的指令是：触发独立警报声音。`,
      "",
      `已执行：蜂鸣/声警报${seconds ? `响 ${seconds} 秒` : "已触发"}，${lightText}`,
      "状态：成功",
      `执行耗时：${duration.toFixed(2)} 秒`,
    ].join("\n");
  }
  if (action === "link") {
    const temp = taskOutput.temperature_c ?? "--";
    const threshold = taskOutput.threshold_c ?? "--";
    const matched = typeof taskOutput.temperature_c === "number" && typeof taskOutput.threshold_c === "number" ? taskOutput.temperature_c > taskOutput.threshold_c : false;
    const executed = taskOutput.alarm === true ? `三色灯变 ${taskOutput.light}，警报已触发` : `三色灯变 ${taskOutput.light}`;
    return [
      `我理解你的指令是：温度阈值联动控制。`,
      "",
      `当前温度：${temp}°C`,
      `判断条件：温度 > ${threshold}°C`,
      `判断结果：${matched ? "成立" : "不成立"}`,
      `已执行：${executed}`,
      "状态：成功",
      `执行耗时：${duration.toFixed(2)} 秒`,
    ].join("\n");
  }
  if (action === "resource_lookup") {
    const groups = Array.isArray(taskOutput.matched_groups)
      ? taskOutput.matched_groups
          .slice(0, 3)
          .map((group) => asRecord(group).title ?? asRecord(group).id)
          .join("、")
      : "无";
    const tools = Array.isArray(taskOutput.matched_tools)
      ? taskOutput.matched_tools
          .slice(0, 4)
          .map((tool) => asRecord(tool).id)
          .join("、")
      : "无";
    return [
      `我理解你的指令是：查询 OpenClaw 已导入的硬件资料和工具。`,
      "",
      `匹配资源：${groups}`,
      `匹配工具：${tools}`,
      `附件索引：openclaw/resources/attachment-index.json`,
      `工具清单：openclaw/tools.catalog.json`,
      "状态：成功",
      `执行耗时：${duration.toFixed(2)} 秒`,
    ].join("\n");
  }
  if (action === "chat") {
    return buildDeterministicQuestionAnswer(instruction, String(payload.hardware ?? "auto"));
  }
  return [`我理解你的指令是：${instruction}`, "", `已执行：${summarizeAction(taskOutput)}`, "状态：成功", `执行耗时：${duration.toFixed(2)} 秒`].join("\n");
}

function compactToolResultForLlm(payload: JsonRecord): JsonRecord {
  const taskOutput = getTaskOutputFromPayload(payload);
  const result = asRecord(payload.result);
  const frameCount = Array.isArray(taskOutput.frames) ? taskOutput.frames.length : undefined;
  const responseCount = Array.isArray(taskOutput.responses) ? taskOutput.responses.length : undefined;
  const compactTaskOutput: JsonRecord = {};
  for (const key of [
    "ok",
    "action",
    "hardware",
    "port",
    "sensor_port",
    "light_port",
    "address",
    "sensor_address",
    "light_address",
    "temperature_c",
    "humidity_rh",
    "threshold_c",
    "light",
    "mode",
    "count",
    "alarm",
    "sound",
    "buzzer",
    "sound_only",
    "duration_sec",
    "sound_folder",
    "sound_track",
    "attempts",
    "baud",
    "register",
    "function",
    "simulated_alarm",
    "diagnostic_hint",
    "message",
  ]) {
    if (taskOutput[key] !== undefined) {
      compactTaskOutput[key] = taskOutput[key];
    }
  }
  if (frameCount !== undefined) {
    compactTaskOutput.frame_count = frameCount;
  }
  if (responseCount !== undefined) {
    compactTaskOutput.response_count = responseCount;
  }
  if (taskOutput.action === "resource_lookup") {
    Object.assign(compactTaskOutput, compactKnowledgeLookupResult(taskOutput));
  }
  if (typeof compactTaskOutput.temperature_c === "number" && typeof compactTaskOutput.threshold_c === "number") {
    compactTaskOutput.matched = compactTaskOutput.temperature_c > compactTaskOutput.threshold_c;
  }
  const command = Array.isArray(payload.command) ? payload.command.slice(0, 24) : payload.command ?? null;
  const llmCommand =
    Array.isArray(command) && (compactTaskOutput.action === "alarm" || compactTaskOutput.sound === true || compactTaskOutput.buzzer === true)
      ? command.filter((item, index, source) => item !== "--count" && source[index - 1] !== "--count")
      : command;
  return {
    ok: payload.ok === true,
    intent: payload.intent ?? null,
    hardware: payload.hardware ?? null,
    command: llmCommand,
    elapsed_sec: result.elapsed_sec ?? null,
    task_output: compactTaskOutput,
    error: payload.error ?? result.stderr ?? null,
  };
}

function zhColor(value: unknown): string {
  const color = String(value ?? "").toLowerCase();
  if (color === "green") {
    return "绿";
  }
  if (color === "yellow") {
    return "黄";
  }
  if (color === "off") {
    return "关";
  }
  return "红";
}

function executeAgentInstruction(instruction: string, hardware: string): {
  completedStatus: number | null;
  payload: JsonRecord;
  stderr: string;
} {
  const completed = spawnSync(
    process.execPath,
    ["dist-js/scripts/openclaw_agent.js", "--instruction", instruction, "--hardware", hardware, "--log", dialogueLogPath()],
    { cwd: ROOT, encoding: "utf8", timeout: 60000 },
  );
  return {
    completedStatus: completed.status,
    payload: lastJsonLine(completed.stdout ?? ""),
    stderr: (completed.stderr ?? completed.error?.message ?? "").trim(),
  };
}

function buildState(entries: DialogueEntry[], serverHardware: string, activePayload?: JsonRecord): JsonRecord {
  const execution = latestExecution(entries);
  const taskOutput = Object.keys(activePayload ?? {}).length > 0 ? getTaskOutputFromPayload(activePayload ?? {}) : getTaskOutputFromEntry(execution);
  const lightResult = asRecord(taskOutput.light_result);
  const sensor = asRecord(taskOutput.sensor);
  const latestSensor = latestSensorReading(entries);
  const activeLight = lightStateFromTaskOutput(taskOutput, execution?.time);
  const latestLight = latestLightState(entries);
  const temperature = asNumber(taskOutput.temperature_c) ?? asNumber(sensor.temperature_c) ?? latestSensor.temperature;
  const humidity = asNumber(taskOutput.humidity_rh) ?? asNumber(sensor.humidity_rh) ?? latestSensor.humidity;
  const light = activeLight?.light ?? latestLight.light ?? normalizeLight(lightResult.light) ?? "unknown";
  const alarm = activeLight?.alarm ?? latestLight.alarm ?? (taskOutput.alarm === true ? "triggered" : "idle");
  const resultPayload = asRecord(execution?.payload);
  const activeIsMock = isMockOutput(taskOutput, activePayload?.hardware ?? serverHardware);
  return {
    temperature,
    humidity,
    temperature_source_time: latestSensor.time ?? null,
    light,
    light_mode: activeLight?.mode ?? latestLight.mode ?? null,
    light_count: activeLight?.count ?? latestLight.count ?? null,
    light_source_time: activeLight?.time ?? latestLight.time ?? null,
    light_source_action: activeLight?.action ?? latestLight.action ?? null,
    light_is_mock: activeLight?.isMock ?? latestLight.isMock ?? false,
    alarm,
    last_instruction: execution?.instruction ?? null,
    last_stage: execution?.stage ?? null,
    last_result: resultPayload.ok === true ? "success" : resultPayload.ok === false ? "failed" : null,
    last_time: execution?.time ?? null,
    last_duration_ms: Math.round((asNumber(resultPayload.elapsed_sec) ?? 0) * 1000),
    is_mock: activeIsMock,
    sensor_is_mock: latestSensor.isMock ?? activeIsMock,
    hardware_mode: activePayload?.hardware ?? serverHardware,
    raw_task_output: taskOutput,
  };
}

function buildHistory(entries: DialogueEntry[]): JsonRecord[] {
  return entries
    .filter((entry) => entry.stage === "execution_result")
    .slice(-24)
    .reverse()
    .map((entry) => {
      const payload = asRecord(entry.payload);
      const taskOutput = getTaskOutputFromEntry(entry);
      return {
        time: entry.time,
        instruction: entry.instruction,
        status: payload.ok === true ? "success" : "failed",
        duration_ms: Math.round((asNumber(payload.elapsed_sec) ?? 0) * 1000),
        action: taskOutput.action ?? null,
        temperature: taskOutput.temperature_c ?? asRecord(taskOutput.sensor).temperature_c ?? null,
        humidity: taskOutput.humidity_rh ?? asRecord(taskOutput.sensor).humidity_rh ?? null,
        light: taskOutput.light ?? asRecord(taskOutput.light_result).light ?? null,
        alarm: taskOutput.alarm ?? null,
        is_mock: isMockOutput(taskOutput),
      };
    });
}

function buildTimeline(entries: DialogueEntry[]): JsonRecord[] {
  return latestTimeline(entries).map((entry, index, list) => {
    const payload = asRecord(entry.payload);
    const previousTime = list[index - 1]?.time ? Date.parse(String(list[index - 1].time)) : null;
    const currentTime = entry.time ? Date.parse(entry.time) : null;
    const deltaMs = previousTime !== null && currentTime !== null ? Math.max(0, currentTime - previousTime) : 0;
    const failed = entry.stage?.includes("failed") || payload.ok === false;
    return {
      time: entry.time,
      stage: entry.stage,
      status: failed ? "failed" : "success",
      delta_ms: deltaMs,
      payload,
    };
  });
}

function diagnostics(): JsonRecord[] {
  return [
    {
      code: "serial_no_response",
      title: "串口无响应",
      hint: "确认 USB 转串口已被系统识别，比赛板供电正常，并检查 sensor/light 端口是否接反。",
    },
    {
      code: "crc_mismatch",
      title: "CRC 错误",
      hint: "优先检查 RS485 A/B 线序、波特率 9600、GND 共地，以及传感器地址是否匹配。",
    },
    {
      code: "ssh_auth_failed",
      title: "SSH 鉴权失败",
      hint: "remote 模式需要能免密或正确输入板端 root 登录凭据；失败时可临时切到 sim 演示 UI 链路。",
    },
    {
      code: "ab_reversed",
      title: "A/B 接反",
      hint: "读数和灯控都超时但串口存在时，交换 RS485 A/B 后重新执行同一条自然语言指令。",
    },
    {
      code: "sensor_addr_unknown",
      title: "传感器地址不确定",
      hint: "保留 sensor-addr AUTO 扫描；如果稳定读到 0x01 或 0x11，可在后续运行中固定地址降低响应时间。",
    },
  ];
}

function buildEvidence(): JsonRecord {
  return {
    root: ROOT,
    hardware_config: readJsonFile(path.join(ROOT, "config", "hardware.json"), {}),
    tools_catalog: readJsonFile(path.join(ROOT, "openclaw", "tools.catalog.json"), {}),
    attachment_index: readJsonFile(path.join(ROOT, "openclaw", "resources", "attachment-index.json"), {}),
    system_prompt_excerpt: clipText(readTextFile(path.join(ROOT, "openclaw", "system-prompt.md")), 2800),
    skill_excerpt: clipText(readTextFile(path.join(ROOT, "skills", "industrial-control-board", "SKILL.md")), 2400),
    current_task_excerpt: clipText(readTextFile(path.join(ROOT, "generated", "current_task.ts")), 5200),
    files: {
      dialogue_log: dialogueLogPath(),
      generated_task: path.join(ROOT, "generated", "current_task.ts"),
      hardware_config: path.join(ROOT, "config", "hardware.json"),
      tools_catalog: path.join(ROOT, "openclaw", "tools.catalog.json"),
      attachment_index: path.join(ROOT, "openclaw", "resources", "attachment-index.json"),
      software_attachments: path.join(ROOT, "openclaw", "resources", "software_attachments"),
      system_prompt: path.join(ROOT, "openclaw", "system-prompt.md"),
      industrial_skill: path.join(ROOT, "skills", "industrial-control-board", "SKILL.md"),
      openclaw_control_ui: path.join(ROOT, "vendor", "openclaw", "ui"),
    },
  };
}

function serveProjectFile(res: ServerResponse, filePath: string, root: string): void {
  const resolved = path.resolve(filePath);
  const resolvedRoot = path.resolve(root);
  if (!resolved.startsWith(resolvedRoot) || !existsSync(resolved) || !statSync(resolved).isFile()) {
    sendText(res, 404, "not found");
    return;
  }
  const stat = statSync(resolved);
  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, {
    "content-type": CONTENT_TYPES[ext] ?? "application/octet-stream",
    "content-length": stat.size,
    "cache-control": "public, max-age=3600",
  });
  createReadStream(resolved).pipe(res);
}

function buildStatus(serverHardware: string, activePayload?: JsonRecord): JsonRecord {
  const entries = readDialogue(120);
  return {
    ok: true,
    root: ROOT,
    hardware: serverHardware,
    llm: publicLlmStatus(getLlmConfig()),
    state: buildState(entries, serverHardware, activePayload),
    timeline: buildTimeline(entries),
    history: buildHistory(entries),
    diagnostics: diagnostics(),
    evidence: buildEvidence(),
    log_count: entries.length,
  };
}

function isQuestionLikeInstruction(instruction: string): boolean {
  return /[？?]|什么|怎么|怎样|如何|为什么|哪(?:些|个|里)|是否|能否|可不可以|可以吗|支持吗|介绍|说明|解释|功能|能力|用途|干什么|做什么/i.test(instruction);
}

function isCapabilityOrUsageQuestion(instruction: string): boolean {
  return (
    /(?:你|系统|Agent|OpenClaw|控制台).{0,12}(?:能|可以|会|支持|干什么|做什么|功能|能力)/i.test(instruction) ||
    /(?:介绍|说明|解释).{0,12}(?:你|系统|Agent|OpenClaw|控制台|功能|能力)/i.test(instruction) ||
    /(?:怎么|怎样|如何).{0,12}(?:使用|操作|演示|运行)/i.test(instruction)
  );
}

function shouldUseKnowledgeLookup(instruction: string): boolean {
  return (
    isCapabilityOrUsageQuestion(instruction) ||
    /你是谁|这(?:是|个).{0,12}(?:系统|项目|方案|控制台)|整个系统|能干什么|能做什么|讲讲|说说|用法|知识库|资料|附件|手册|说明书|接线|线序|连接|硬件|控制板|JHB100|中原一号|传感器|温湿度|三色灯|报警器|蜂鸣|RS485|Modbus|串口|SSH|SSCOM|MobaXterm|架构|拓扑|流程|链路|原理|模块|排障|诊断|验收|证据|导出|限制|不支持|蓝灯/i.test(
      instruction,
    ) ||
    (isQuestionLikeInstruction(instruction) &&
      /你|系统|项目|方案|控制台|agent|openclaw|fusionclaw|工控板|赛题|能力|功能|使用|操作|演示/i.test(instruction))
  );
}

function isPoliteConcreteRequest(instruction: string): boolean {
  return /请|帮我|给我|把|现在|马上|立刻|一下|执行/i.test(instruction);
}

function isExplicitHardwareInstruction(instruction: string): boolean {
  const text = instruction.trim();
  if (!text) {
    return false;
  }
  const liveRead = /(?:读取|读一下|获取|查看|测一下|当前|现在|多少度|湿度.*多少|温度.*多少).{0,12}(?:温湿度|温度|湿度|传感器)|(?:温湿度|温度|湿度|传感器).{0,12}(?:读取|读一下|获取|查看|测一下|多少)/i.test(text);
  const lightCommand = /(?:三色灯|红灯|绿灯|黄灯|灯|red|green|yellow|off).{0,12}(?:变|改|设|设置|亮|点亮|打开|开启|关灯|关闭|关掉|熄灭|闪烁|爆闪|控制)|(?:关灯|关闭三色灯|熄灭三色灯|红灯|绿灯|黄灯|三色灯变|绿色闪烁|红色闪烁|黄色闪烁)/i.test(text);
  const alarmCommand = /(?:触发|播放|让|使|启动|开启|响起|响一下).{0,12}(?:警报|报警|蜂鸣|蜂鸣器|声光|声音|alarm|buzzer)|(?:警报|报警|蜂鸣|蜂鸣器|声光).{0,12}(?:响|触发|播放|启动|开启|一下|\d+\s*(?:秒|s))/i.test(text);
  const linkCommand = /(?:如果|当|温度|湿度).{0,28}(?:超过|低于|大于|小于|阈值|否则|联动).{0,28}(?:灯|红|绿|黄|报警|警报)|(?:超过|低于|大于|小于).{0,16}(?:变红|变绿|变黄|报警|警报|三色灯)/i.test(text);
  const statusCommand = /(?:自检|诊断|doctor|status).{0,12}(?:硬件|板|串口|系统|RS485)?/i.test(text);
  const resourceCommand = /(?:打开|查询|查找|搜索|找一下|给我).{0,12}(?:接线图|手册|说明书|附件|资料|SSCOM|MobaXterm|JHB100|中原一号)|(?:接线图|手册|说明书|附件|资料).{0,12}(?:打开|查询|查找|搜索|在哪里)/i.test(text);
  const explicit = liveRead || lightCommand || alarmCommand || linkCommand || statusCommand || resourceCommand;
  if (!explicit) {
    return false;
  }
  if (isCapabilityOrUsageQuestion(text) && isQuestionLikeInstruction(text) && !isPoliteConcreteRequest(text)) {
    return false;
  }
  return true;
}

function buildDeterministicQuestionAnswer(instruction: string, hardware: string): string {
  if (/蓝灯|blue/i.test(instruction)) {
    return [
      "当前这套 OpenClaw 工控板系统不支持蓝灯。",
      "",
      "三色声光报警器是 YX75R-RYG，已实现红、黄、绿、关灯、慢闪/爆闪，以及独立声警报/蜂鸣播放。蓝色不在这块硬件的能力范围内，所以我不会把“蓝灯”伪装成可执行动作。你可以改用“红灯”“黄灯”“绿灯”“关灯”或“警报声响 3 秒”。",
    ].join("\n");
  }
  if (/接线|怎么接|连接|线序/i.test(instruction)) {
    return [
      "这套系统通过 JHB100 控制板走 RS485/Modbus 连接温湿度传感器和三色声光报警器。",
      "",
      "温湿度传感器 WS105/WS115：红线接 VIN/VCC，黑线接 GND，黄线接 485A，白线接 485B，9600 baud、8N1。三色灯 YX75R-RYG：单独接 DC 6-30V 电源，RS485 A/B 接 USB-RS485 或 JHB100 对应串口。真实硬件模式下默认传感器走 /dev/ttyUSB1，三色灯走 /dev/ttyUSB0；无响应时优先检查供电、A/B 是否接反、GND 是否共地。",
    ].join("\n");
  }
  if (/怎么|怎样|如何|使用|操作|演示|介绍|功能|能力|干什么|做什么|你可以|能做/i.test(instruction)) {
    return [
      "我可以把你的自然语言分成“普通问题”和“硬件指令”两类；普通问题会直接解释，明确硬件指令才会执行设备。",
      "",
      "我能做的事主要有四类：1. 读取 WS105/WS115 温湿度传感器，返回温度、湿度和执行证据；2. 控制 YX75R-RYG 三色声光报警器，比如红/黄/绿/关灯、闪烁、爆闪和独立蜂鸣警报；3. 做阈值联动，比如“温度超过 25°C 时红灯报警，否则绿灯”；4. 帮你查 JHB100、RS485、接线、手册附件、串口和 SSH 排障信息。",
      "",
      `你现在选择的硬件模式是 ${hardware}。可以直接输入：“读取当前温湿度”“三色灯变红”“绿色闪烁 5 次”“警报声响 3 秒”“温度超过 25°C 时三色灯变红并报警，否则变绿”。`,
    ].join("\n");
  }
  return [
    "这是一个 OpenClaw 工控板 Agent，我会先判断你是在提问还是要执行硬件动作。",
    "",
    "如果你问系统能力、硬件限制、接线方法或使用步骤，我会直接给出说明；如果你明确要求读取传感器、控制三色灯、触发警报或做温度阈值联动，我才会调用硬件工具并返回执行结果。当前系统覆盖 JHB100 控制板、WS105/WS115 温湿度传感器、YX75R-RYG 红黄绿三色声光报警器、RS485/Modbus 控制链路和日志证据导出。",
  ].join("\n");
}

function listStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String).filter(Boolean) : [];
}

function compactKnowledgeLookupResult(lookup: JsonRecord): JsonRecord {
  const capability = asRecord(lookup.capability_summary);
  return {
    action: lookup.action ?? "resource_lookup",
    query: lookup.query ?? "",
    query_type: lookup.query_type ?? "targeted_lookup",
    topics: Array.isArray(lookup.topics) ? lookup.topics.map(String).slice(0, 8) : [],
    total_attachment_files: lookup.total_attachment_files ?? null,
    hardware_summary: lookup.hardware_summary ?? null,
    capability_summary: {
      capabilities: listStrings(capability.capabilities).slice(0, 8),
      example_instructions: listStrings(capability.example_instructions).slice(0, 8),
      limitations: listStrings(capability.limitations).slice(0, 5),
      sources: listStrings(capability.sources),
    },
    answer_sections: Array.isArray(lookup.answer_sections)
      ? lookup.answer_sections.slice(0, 8).map((section) => {
          const record = asRecord(section);
          return {
            title: record.title,
            bullets: listStrings(record.bullets).slice(0, 8),
            source: record.source,
          };
        })
      : [],
    matched_groups: Array.isArray(lookup.matched_groups)
      ? lookup.matched_groups.slice(0, 5).map((group) => {
          const record = asRecord(group);
          return {
            id: record.id,
            title: record.title,
            purpose: record.purpose,
            file_count: Array.isArray(record.files) ? record.files.length : 0,
          };
        })
      : [],
    matched_tools: Array.isArray(lookup.matched_tools)
      ? lookup.matched_tools.slice(0, 10).map((tool) => {
          const record = asRecord(tool);
          return {
            id: record.id,
            label: record.label,
            description: record.description,
            group: record.group,
          };
        })
      : [],
    indexes: lookup.indexes ?? null,
  };
}

function buildKnowledgeLookupToolCall(lookup: JsonRecord): JsonRecord {
  const query = String(lookup.query ?? "");
  return {
    name: "hardware_knowledge_lookup",
    status: lookup.ok === true ? "success" : "error",
    input: { query },
    plan: ["读取硬件配置、工具目录、系统提示词、Skill 和附件索引", "匹配可用工具、能力边界和附件资源"],
    command: ["node", "dist-js/scripts/openclaw_tools.js", "lookup", "--query", query],
    result: compactKnowledgeLookupResult(lookup),
  };
}

function buildDeterministicKnowledgeAnswer(instruction: string, hardware: string, lookup: JsonRecord): string {
  const compact = compactKnowledgeLookupResult(lookup);
  const capability = asRecord(compact.capability_summary);
  const capabilities = listStrings(capability.capabilities).slice(0, 7);
  const examples = listStrings(capability.example_instructions).slice(0, 6);
  const limitations = listStrings(capability.limitations).slice(0, 3);
  const answerSections = Array.isArray(compact.answer_sections) ? compact.answer_sections.map(asRecord) : [];
  const groups = Array.isArray(compact.matched_groups)
    ? compact.matched_groups
        .map((group) => String(asRecord(group).title ?? asRecord(group).id ?? ""))
        .filter(Boolean)
        .slice(0, 4)
    : [];
  const tools = Array.isArray(compact.matched_tools)
    ? compact.matched_tools
        .map((tool) => String(asRecord(tool).id ?? ""))
        .filter(Boolean)
        .slice(0, 8)
    : [];
  return [
    "我已经先查本地 OpenClaw 硬件知识库，再根据知识库回答；这类问题不会误触发真实硬件。",
    "",
    `你问的是：${instruction}`,
    `当前硬件模式：${hardware}`,
    `知识库来源：config/hardware.json、openclaw/tools.catalog.json、system-prompt、industrial-control-board Skill、附件索引（共 ${compact.total_attachment_files ?? "--"} 个文件）。`,
    groups.length ? `匹配到的资料：${groups.join("、")}。` : "",
    tools.length ? `匹配到的工具：${tools.join("、")}。` : "",
    "",
    answerSections.length ? "知识库回答：" : "我可以做：",
    ...(answerSections.length
      ? answerSections.flatMap((section) => {
          const title = String(section.title ?? "知识条目");
          const bullets = listStrings(section.bullets);
          return [`${title}：`, ...bullets.map((item, index) => `${index + 1}. ${item}`)];
        })
      : capabilities.map((item, index) => `${index + 1}. ${item}`)),
    "",
    `常用指令示例：${examples.join("；")}。`,
    limitations.length ? `明确限制：${limitations.join("；")}。` : "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function syntheticChatPayload(instruction: string, hardware: string, elapsedMs: number): JsonRecord {
  return {
    ok: true,
    intent: "answer",
    hardware,
    stage: "llm_answer",
    result: {
      ok: true,
      action: "llm_answer",
      task_output: {
        ok: true,
        action: "chat",
        instruction,
        hardware,
        elapsed_ms: elapsedMs,
      },
    },
  };
}

function syntheticKnowledgePayload(instruction: string, hardware: string, elapsedMs: number, lookup: JsonRecord): JsonRecord {
  return {
    ok: lookup.ok === true,
    intent: "answer",
    hardware,
    stage: "knowledge_lookup",
    result: {
      ok: lookup.ok === true,
      action: "resource_lookup",
      elapsed_sec: elapsedMs / 1000,
      task_output: {
        ...lookup,
        instruction,
        hardware,
        elapsed_ms: elapsedMs,
      },
    },
  };
}

async function handleChat(req: IncomingMessage, res: ServerResponse, serverHardware: string): Promise<void> {
  const requestStarted = performance.now();
  try {
    const body = JSON.parse(await collectBody(req)) as { instruction?: string; hardware?: string; session_id?: string };
    const instruction = String(body.instruction ?? "").trim();
    if (!instruction) {
      sendJson(res, 400, { ok: false, error: "instruction is required" });
      return;
    }
    const hardware = String(body.hardware ?? serverHardware ?? "auto");
    mkdirSync(path.dirname(dialogueLogPath()), { recursive: true });
    const session = getOrCreateWebSession(typeof body.session_id === "string" ? body.session_id : undefined, hardware);
    appendWebMessage(session.session_id, hardware, {
      id: randomUUID(),
      role: "user",
      text: instruction,
      createdAt: new Date().toISOString(),
    });

    const explicitHardware = isExplicitHardwareInstruction(instruction);
    const knowledgeLookup = !explicitHardware && shouldUseKnowledgeLookup(instruction) ? hardwareKnowledgeLookup(instruction) : null;
    const llmConfig = getLlmConfig();
    const llm = publicLlmStatus(llmConfig);
    if (!llmConfig.configured) {
      const status = buildStatus(hardware);
      if (!explicitHardware) {
        const elapsedMs = Math.round(performance.now() - requestStarted);
        const payload = knowledgeLookup
          ? syntheticKnowledgePayload(instruction, hardware, elapsedMs, knowledgeLookup)
          : syntheticChatPayload(instruction, hardware, elapsedMs);
        const reply = knowledgeLookup
          ? buildDeterministicKnowledgeAnswer(instruction, hardware, knowledgeLookup)
          : buildDeterministicQuestionAnswer(instruction, hardware);
        const responsePayload = {
          ok: true,
          session_id: session.session_id,
          session,
          reply,
          summary: `${instruction} · ${knowledgeLookup ? "已查询知识库并回答" : "已回答"}`,
          planner: "openclaw_agent_offline_answer",
          llm,
          intent: "answer",
          hardware,
          tool_calls: knowledgeLookup ? [buildKnowledgeLookupToolCall(knowledgeLookup)] : [],
          duration_ms: elapsedMs,
          is_mock: asRecord(status.state).is_mock === true,
          state: status.state,
          timeline: status.timeline,
          history: status.history,
          diagnostics: status.diagnostics,
          evidence: status.evidence,
          payload,
          stderr: "",
          error: null,
        };
        appendWebMessage(session.session_id, hardware, {
          id: randomUUID(),
          role: "agent",
          text: reply,
          createdAt: new Date().toISOString(),
          response: responsePayload,
        });
        const restored = sessionPayload(session.session_id, hardware);
        sendJson(res, 200, { ...responsePayload, session: restored.session, sessions: restored.sessions, messages: restored.messages });
        return;
      }
      const responsePayload = {
        ok: false,
        session_id: session.session_id,
        session,
        reply: `LLM 未配置，Chat Agent 已停止执行。请在后端环境变量中配置：${llmConfig.missing.join("、")}。`,
        planner: "openclaw_agent_unconfigured",
        llm,
        intent: null,
        tool_calls: [],
        duration_ms: Math.round(performance.now() - requestStarted),
        state: status.state,
        timeline: status.timeline,
        history: status.history,
        diagnostics: status.diagnostics,
        evidence: status.evidence,
        payload: null,
        error: `LLM 未配置：缺少 ${llmConfig.missing.join(", ")}`,
      };
      appendWebMessage(session.session_id, hardware, {
        id: randomUUID(),
        role: "agent",
        text: responsePayload.reply,
        createdAt: new Date().toISOString(),
        response: responsePayload,
        error: responsePayload.error,
      });
      const restored = sessionPayload(session.session_id, hardware);
      sendJson(res, 503, { ...responsePayload, session: restored.session, sessions: restored.sessions, messages: restored.messages });
      return;
    }

    const planner = explicitHardware ? "openclaw_codegen" : "openclaw_agent";
    let execution: { completedStatus: number | null; payload: JsonRecord; stderr: string };

    if (explicitHardware) {
      execution = executeAgentInstruction(instruction, hardware);
    } else if (knowledgeLookup) {
      const elapsedMs = Math.round(performance.now() - requestStarted);
      execution = {
        completedStatus: knowledgeLookup.ok === true ? 0 : 1,
        payload: syntheticKnowledgePayload(instruction, hardware, elapsedMs, knowledgeLookup),
        stderr: "",
      };
    } else {
      const elapsedMs = Math.round(performance.now() - requestStarted);
      execution = {
        completedStatus: 0,
        payload: syntheticChatPayload(instruction, hardware, elapsedMs),
        stderr: "",
      };
    }

    const durationMs = Math.round(performance.now() - requestStarted);
    const payload = execution.payload;
    const stderr = execution.stderr;
    const ok = execution.completedStatus === 0 && payload.ok === true;
    const status = buildStatus(hardware, payload);
    const deterministicReply = knowledgeLookup ? buildDeterministicKnowledgeAnswer(instruction, hardware, knowledgeLookup) : buildSummary(instruction, payload, durationMs);
    let reply = deterministicReply;
    let finalLlm: JsonRecord = { ...llm };
    if (explicitHardware) {
      const finalResult = await answerWithLlm({
        config: llmConfig,
        root: ROOT,
        instruction,
        plan: {
          intent: "answer",
          tool_name: "answer_hardware_question",
          tool_args: { instruction, hardware },
          natural_language_intent: instruction,
          plan: ["OpenClaw Agent 先生成 current_task.ts", "编译生成代码", "串行执行硬件工具并返回真实结果"],
          requires_tool: true,
        },
        toolResult: compactToolResultForLlm(payload),
        deterministicSummary: deterministicReply,
      });
      finalLlm = {
        ...llm,
        agent_label: planner,
        answer_model: finalResult.model ?? llm.model,
        answer_duration_ms: finalResult.duration_ms,
      };
      if (finalResult.ok && finalResult.value) {
        reply = finalResult.value;
      } else {
        finalLlm.answer_fallback = "deterministic_tool_summary";
        finalLlm.answer_fallback_reason = finalResult.error ?? "LLM final answer failed";
      }
    } else {
      const directResult = await answerGeneralChatWithLlm({
        config: llmConfig,
        root: ROOT,
        instruction,
        hardware,
        knowledgeResult: knowledgeLookup ?? undefined,
      });
      finalLlm = {
        ...llm,
        agent_label: planner,
        answer_model: directResult.model ?? llm.model,
        answer_duration_ms: directResult.duration_ms,
      };
      if (directResult.ok && directResult.value) {
        reply = directResult.value;
      } else {
        finalLlm.answer_fallback = "deterministic_chat_summary";
        finalLlm.answer_fallback_reason = directResult.error ?? "LLM direct answer failed";
      }
    }
    const taskOutput = getTaskOutputFromPayload(payload);
    const toolCalls = explicitHardware
      ? [
          {
            name: taskOutput.action === "resource_lookup" ? "hardware_knowledge_lookup" : payload.intent ?? "openclaw_agent",
            status: ok ? "success" : "error",
            input: { instruction },
            plan: ["LLM 生成 current_task.ts", "TypeScript 编译", "硬件串行执行", "结果回传 Chat"],
            command: payload.command ?? null,
            result: taskOutput.action === "resource_lookup" ? compactKnowledgeLookupResult(taskOutput) : taskOutput,
          },
        ]
      : knowledgeLookup
        ? [buildKnowledgeLookupToolCall(knowledgeLookup)]
        : [];
    const responsePayload = {
      ok,
      session_id: session.session_id,
      session,
      reply,
      summary: `${instruction} · ${ok ? "完成" : "失败"}`,
      planner,
      llm: finalLlm,
      intent: payload.intent ?? null,
      hardware,
      tool_calls: toolCalls,
      duration_ms: durationMs,
      is_mock: asRecord(status.state).is_mock === true,
      state: status.state,
      timeline: status.timeline,
      history: status.history,
      diagnostics: status.diagnostics,
      evidence: status.evidence,
      payload,
      stderr,
      error: ok ? null : stderr || asRecord(payload).error || "Agent execution failed",
    };
    appendWebMessage(session.session_id, hardware, {
      id: randomUUID(),
      role: "agent",
      text: reply,
      createdAt: new Date().toISOString(),
      response: responsePayload,
      error: typeof responsePayload.error === "string" ? responsePayload.error : undefined,
    });
    const restored = sessionPayload(session.session_id, hardware);
    sendJson(res, ok ? 200 : 500, {
      ...responsePayload,
      session: restored.session,
      sessions: restored.sessions,
      messages: restored.messages,
    });
  } catch (error) {
    sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

async function handleLlmHealth(res: ServerResponse): Promise<void> {
  const llmConfig = getLlmConfig();
  const voiceConfig = getVoiceConfig();
  const health = await checkLlmHealth(llmConfig);
  sendJson(res, health.ok ? 200 : 503, {
    ok: health.ok,
    llm: {
      ...publicLlmStatus(llmConfig),
      health_duration_ms: health.duration_ms,
      health_error: health.ok ? null : health.error,
    },
    voice: {
      provider: voiceConfig.provider,
      base_url_present: Boolean(voiceConfig.baseUrl),
      api_key_present: Boolean(voiceConfig.apiKey),
      model: voiceConfig.model || null,
      language: voiceConfig.language || null,
      reuse_llm: voiceConfig.reuseLlm,
      configured: voiceConfig.configured,
      missing: voiceConfig.missing,
    },
  });
}

async function handleVoiceTranscribe(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const requestUrl = new URL(req.url ?? "/api/voice/transcribe", "http://127.0.0.1");
  const audio = await collectBuffer(req);
  if (audio.length === 0) {
    appendVoiceTranscribeLog({
      ok: false,
      status: "empty_body",
      input_bytes: 0,
      input_filename: requestUrl.searchParams.get("filename") || "voice.webm",
      input_mime_type: req.headers["content-type"] || "audio/webm",
      error: "audio body is required",
    });
    sendJson(res, 400, { ok: false, error: "audio body is required" });
    return;
  }
  const contentType = req.headers["content-type"];
  const mimeType = Array.isArray(contentType) ? contentType[0] : contentType || "audio/webm";
  const filename = requestUrl.searchParams.get("filename") || "voice.webm";
  const result = await transcribeAudioBuffer({
    audio,
    filename,
    mimeType,
  });
  const diagnostics = result.diagnostics ?? {};
  appendVoiceTranscribeLog({
    ok: result.ok,
    status: result.ok ? "success" : result.failure_kind ?? "failed",
    input_bytes: audio.length,
    input_filename: filename,
    input_mime_type: mimeType,
    prepared_bytes: diagnostics.prepared_bytes ?? null,
    prepared_filename: diagnostics.prepared_filename ?? null,
    prepared_mime_type: diagnostics.prepared_mime_type ?? null,
    transcode_wav: diagnostics.transcode_wav ?? null,
    attempted_models: diagnostics.attempted_models ?? [],
    model: result.model ?? null,
    duration_ms: result.duration_ms,
    error: result.ok ? null : result.error ?? null,
  });
  sendJson(res, result.ok ? 200 : 503, {
    ok: result.ok,
    transcript: result.value ?? "",
    model: result.model,
    duration_ms: result.duration_ms,
    error: result.ok ? null : result.error,
  });
}

function resolveUiDist(): string | null {
  return UI_DIST_CANDIDATES.find((candidate) => existsSync(path.join(candidate, "index.html"))) ?? null;
}

function staticFallbackHtml(serverHardware: string): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>OpenClaw Industrial Board</title>
  <style>
    body{margin:0;background:#0e1015;color:#f4f4f5;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
    main{min-height:100vh;display:grid;place-items:center;padding:24px}
    section{width:min(720px,100%);border:1px solid #2e3040;background:#161920;padding:24px;border-radius:8px}
    code{color:#5eead4}
  </style>
</head>
<body>
  <main>
    <section>
      <h1>OpenClaw 工控板控制台还未构建</h1>
      <p>请先运行 <code>npm --prefix vendor/openclaw/ui install</code> 和 <code>npm --prefix vendor/openclaw/ui run build</code>，然后重新启动 <code>npm run openclaw:web -- --hardware ${serverHardware}</code>。</p>
      <p>API 已可用：<code>/api/status</code>、<code>/api/chat</code>、<code>/api/history</code>、<code>/api/source/current_task</code>。</p>
    </section>
  </main>
</body>
</html>`;
}

function serveStatic(req: IncomingMessage, res: ServerResponse, serverHardware: string): boolean {
  if (!req.url || req.url.startsWith("/api/")) {
    return false;
  }
  const dist = resolveUiDist();
  if (!dist) {
    const body = staticFallbackHtml(serverHardware);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-length": Buffer.byteLength(body) });
    res.end(body);
    return true;
  }

  const requestUrl = new URL(req.url, `http://127.0.0.1`);
  const pathname = decodeURIComponent(requestUrl.pathname);
  const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const resolved = path.resolve(dist, relative);
  if (!resolved.startsWith(path.resolve(dist))) {
    sendText(res, 403, "forbidden");
    return true;
  }

  const filePath = existsSync(resolved) && statSync(resolved).isFile() ? resolved : path.join(dist, "index.html");
  const ext = path.extname(filePath);
  const stat = statSync(filePath);
  res.writeHead(200, {
    "content-type": CONTENT_TYPES[ext] ?? "application/octet-stream",
    "content-length": stat.size,
    "cache-control": filePath.endsWith("index.html") ? "no-store" : "public, max-age=3600",
  });
  createReadStream(filePath).pipe(res);
  return true;
}

export function createOpenClawRequestHandler(args: ServerArgs): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    if (req.method === "GET" && req.url?.startsWith("/api/llm/health")) {
      void handleLlmHealth(res).catch((error) => sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) }));
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/api/status")) {
      sendJson(res, 200, buildStatus(args.hardware));
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/api/history")) {
      sendJson(res, 200, { ok: true, history: buildHistory(readDialogue(240)), timeline: buildTimeline(readDialogue(120)) });
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/api/sessions/current")) {
      const requestUrl = new URL(req.url, "http://127.0.0.1");
      sendJson(res, 200, sessionPayload(requestUrl.searchParams.get("session_id") ?? undefined, args.hardware));
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/api/sessions")) {
      const db = readWebSessionDb();
      sendJson(res, 200, {
        ok: true,
        sessions: db.sessions,
        current: db.sessions[0] ?? null,
        current_session_id: db.sessions[0]?.session_id ?? null,
        storage: {
          type: "jsonl",
          path: sessionLogPath(),
        },
      });
      return;
    }
    if (req.method === "POST" && (req.url === "/api/session/new" || req.url === "/api/sessions/new")) {
      void collectBody(req)
        .then((raw) => {
          const body = raw.trim() ? (JSON.parse(raw) as { hardware?: string; title?: string }) : {};
          const session = createWebSession(String(body.hardware ?? args.hardware ?? "auto"), String(body.title ?? "新对话"));
          sendJson(res, 200, sessionPayload(session.session_id, session.hardware));
        })
        .catch((error) => sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) }));
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/api/evidence")) {
      sendJson(res, 200, { ok: true, evidence: buildEvidence() });
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/api/tools")) {
      sendJson(res, 200, {
        ok: true,
        tools_catalog: readJsonFile(path.join(ROOT, "openclaw", "tools.catalog.json"), {}),
        attachment_index: readJsonFile(path.join(ROOT, "openclaw", "resources", "attachment-index.json"), {}),
      });
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/api/source/current_task")) {
      const source = readTextFile(path.join(ROOT, "generated", "current_task.ts"), "current_task.ts not found");
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "content-length": Buffer.byteLength(source) });
      res.end(source);
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/openclaw/resources/")) {
      const requestUrl = new URL(req.url, "http://127.0.0.1");
      serveProjectFile(res, path.join(ROOT, decodeURIComponent(requestUrl.pathname)), path.join(ROOT, "openclaw", "resources"));
      return;
    }
    if (req.method === "POST" && req.url === "/api/chat") {
      void handleChat(req, res, args.hardware);
      return;
    }
    if (req.method === "POST" && req.url?.startsWith("/api/voice/transcribe")) {
      void handleVoiceTranscribe(req, res).catch((error) => sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) }));
      return;
    }
    if (req.method === "GET" && serveStatic(req, res, args.hardware)) {
      return;
    }
    sendText(res, 404, "not found");
  };
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const server = createServer(createOpenClawRequestHandler(args));
  server.listen(args.port, "127.0.0.1", () => {
    console.log(`OpenClaw Industrial Board UI: http://127.0.0.1:${args.port}`);
    console.log(`serving ${resolveUiDist() ?? "fallback html until vendor/openclaw/ui is built"}`);
  });
}

if (require.main === module) {
  main();
}
