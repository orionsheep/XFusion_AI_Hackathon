import { LitElement, css, html, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import { getSafeLocalStorage } from "./local-storage.ts";

type PlannerMode = "llm" | "rules_fallback" | "llm_unconfigured" | "idle" | string;
type DragPane = "left" | "right" | null;
type JsonKind = "array" | "object" | "string" | "number" | "boolean" | "null" | "empty";

interface LlmStatus {
  provider?: string;
  configured?: boolean;
  base_url_present?: boolean;
  api_key_present?: boolean;
  model?: string | null;
  missing?: string[];
  planner_duration_ms?: number;
  answer_duration_ms?: number;
  planner_error?: string;
  answer_error?: string;
  health_error?: string | null;
  health_duration_ms?: number;
}

interface VoiceStatus {
  provider?: string;
  base_url_present?: boolean;
  api_key_present?: boolean;
  configured?: boolean;
  model?: string | null;
  language?: string | null;
  reuse_llm?: boolean;
  missing?: string[];
}

interface LlmHealthResponse {
  ok?: boolean;
  llm?: LlmStatus;
  voice?: VoiceStatus;
  error?: string | null;
}

interface VoiceTranscribeResponse {
  ok?: boolean;
  transcript?: string;
  model?: string | null;
  duration_ms?: number;
  error?: string | null;
}

interface BoardState {
  temperature?: number | null;
  humidity?: number | null;
  light?: string | null;
  light_mode?: string | null;
  light_count?: number | null;
  light_source_time?: string | null;
  light_source_action?: string | null;
  light_is_mock?: boolean;
  alarm?: string | null;
  last_instruction?: string | null;
  last_stage?: string | null;
  last_result?: string | null;
  last_time?: string | null;
  last_duration_ms?: number | null;
  is_mock?: boolean;
  sensor_is_mock?: boolean;
  temperature_source_time?: string | null;
  hardware_mode?: string;
  raw_task_output?: unknown;
}

interface TimelineItem {
  time?: string;
  stage?: string;
  status?: "success" | "failed" | string;
  delta_ms?: number;
  payload?: unknown;
}

interface HistoryItem {
  time?: string;
  instruction?: string;
  status?: string;
  duration_ms?: number;
  action?: string | null;
  temperature?: number | null;
  humidity?: number | null;
  light?: string | null;
  alarm?: boolean | null;
  is_mock?: boolean;
}

interface EvidencePayload {
  root?: string;
  hardware_config?: unknown;
  tools_catalog?: unknown;
  attachment_index?: unknown;
  system_prompt_excerpt?: string;
  skill_excerpt?: string;
  current_task_excerpt?: string;
  files?: Record<string, string>;
}

interface DiagnosticItem {
  code?: string;
  title?: string;
  hint?: string;
}

interface StatusResponse {
  ok?: boolean;
  root?: string;
  hardware?: string;
  llm?: LlmStatus;
  state?: BoardState;
  timeline?: TimelineItem[];
  history?: HistoryItem[];
  diagnostics?: DiagnosticItem[];
  evidence?: EvidencePayload;
}

interface ToolCall {
  name?: string;
  status?: string;
  input?: unknown;
  plan?: string[];
  command?: string | null;
  result?: unknown;
}

interface ChatResponse extends StatusResponse {
  ok?: boolean;
  session_id?: string;
  session?: WebSession;
  sessions?: WebSession[];
  messages?: ChatMessage[];
  reply?: string;
  summary?: string;
  planner?: PlannerMode;
  intent?: string | null;
  hardware?: string;
  tool_calls?: ToolCall[];
  duration_ms?: number;
  is_mock?: boolean;
  payload?: unknown;
  stderr?: string;
  error?: string | null;
}

interface ChatMessage {
  id: string;
  role: "user" | "agent" | "system";
  text: string;
  createdAt: string;
  response?: ChatResponse;
  pending?: boolean;
  error?: string;
}

interface WebSession {
  session_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  hardware: string;
  message_count: number;
}

interface SessionResponse {
  ok?: boolean;
  session_id?: string;
  current_session_id?: string;
  session?: WebSession;
  current?: WebSession | null;
  sessions?: WebSession[];
  messages?: ChatMessage[];
  storage?: {
    type?: string;
    path?: string;
  };
  error?: string;
}

interface LayoutSizes {
  left: number;
  right: number;
}

const DEFAULT_LAYOUT: LayoutSizes = { left: 270, right: 420 };
const LAYOUT_STORAGE_KEY = "openclaw.industrial.layout.v2";
const SESSION_STORAGE_KEY = "openclaw.industrial.session_id";
const HISTORY_LIMIT = 20;
const WELCOME_TEXT =
  "FusionClaw 工控板 Agent 控制台已加载。Chat 会进入 FusionClaw Agent 决策链路，再执行工具，并把真实工具结果回传给 LLM 生成最终回复。";

function brandDisplayText(value: string): string {
  return value.replace(/\bOpenClaw\b/g, "FusionClaw");
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function loadLayout(): LayoutSizes {
  try {
    const raw = getSafeLocalStorage()?.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_LAYOUT;
    }
    const parsed = JSON.parse(raw) as Partial<LayoutSizes>;
    return {
      left: clamp(Number(parsed.left ?? DEFAULT_LAYOUT.left), 220, 420),
      right: clamp(Number(parsed.right ?? DEFAULT_LAYOUT.right), 330, 620),
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

function saveLayout(layout: LayoutSizes): void {
  try {
    getSafeLocalStorage()?.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Layout persistence is best-effort; dragging should never fail because storage is unavailable.
  }
}

function loadStoredSessionId(): string {
  try {
    return getSafeLocalStorage()?.getItem(SESSION_STORAGE_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

function saveStoredSessionId(sessionId: string): void {
  try {
    const storage = getSafeLocalStorage();
    if (!storage) {
      return;
    }
    if (sessionId.trim()) {
      storage.setItem(SESSION_STORAGE_KEY, sessionId.trim());
    } else {
      storage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // The backend is the durable source of truth; localStorage just remembers the selected session.
  }
}

function shortSessionId(sessionId: string): string {
  return sessionId.length > 12 ? `${sessionId.slice(0, 8)}…${sessionId.slice(-4)}` : sessionId || "pending";
}

function welcomeMessage(sessionId = ""): ChatMessage {
  return {
    id: `welcome-${sessionId || "default"}`,
    role: "system",
    text: WELCOME_TEXT,
    createdAt: new Date().toISOString(),
  };
}

async function readJsonResponse<T>(response: Response): Promise<T> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    throw new Error(`后端接口未返回 JSON：HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

function jsonKind(value: unknown): JsonKind {
  if (value === undefined || value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? "empty" : "array";
  }
  if (typeof value === "object") {
    return Object.keys(value as Record<string, unknown>).length === 0 ? "empty" : "object";
  }
  if (typeof value === "boolean") {
    return "boolean";
  }
  if (typeof value === "number") {
    return "number";
  }
  return "string";
}

function jsonSummary(value: unknown): string {
  if (Array.isArray(value)) {
    return `${value.length} items`;
  }
  if (value && typeof value === "object") {
    const count = Object.keys(value as Record<string, unknown>).length;
    return `${count} fields`;
  }
  if (value === null || value === undefined) {
    return "null";
  }
  if (typeof value === "string") {
    return `${value.length} chars`;
  }
  return String(value);
}

function jsonPreview(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.length}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value as Record<string, unknown>).length}}`;
  }
  if (value === null || value === undefined) {
    return "null";
  }
  if (typeof value === "string") {
    return value;
  }
  return String(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function numberText(value: unknown, digits = 1): string | null {
  const number = asNumber(value);
  if (number === null) {
    return null;
  }
  return Number.isInteger(number) ? String(number) : number.toFixed(digits);
}

function firstToolResult(response: ChatResponse): Record<string, unknown> {
  return asRecord(response.tool_calls?.[0]?.result);
}

function formatTime(value?: string | null): string {
  if (!value) {
    return "--";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleTimeString("zh-CN", { hour12: false });
}

function timeMs(value?: string | null): number | null {
  if (!value) {
    return null;
  }
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function decisionModeLabel(mode?: PlannerMode | null): string {
  const labels: Record<string, string> = {
    llm: "FusionClaw Agent 决策模式",
    rules_fallback: "FusionClaw 规则兜底模式",
    llm_unconfigured: "FusionClaw 待配置模式",
    openclaw_agent: "FusionClaw Agent 会话",
    openclaw_fast_path: "FusionClaw 工具快路径",
    openclaw_codegen: "FusionClaw LLM 代码生成",
    openclaw_agent_unconfigured: "FusionClaw 待配置模式",
    idle: "FusionClaw 待命",
  };
  const normalized = String(mode ?? "idle").trim();
  return labels[normalized] ?? `FusionClaw 决策模式：${normalized}`;
}

function friendlyTransportError(message: string): string {
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return "后端连接暂时不可用，已保留当前界面信息。";
  }
  return message;
}

function stageLabel(stage?: string): string {
  const labels: Record<string, string> = {
    instruction_received: "指令接收",
    ai_analysis: "AI 分析",
    compile_start: "代码编译开始",
    compile_ok: "代码编译通过",
    compile_failed: "代码编译失败",
    execution_start: "硬件执行开始",
    execution_result: "执行结果",
  };
  return labels[stage ?? ""] ?? stage ?? "等待链路";
}

function actionLabel(action?: string | null): string {
  const labels: Record<string, string> = {
    read: "读取温湿度",
    light: "三色灯控制",
    link: "温度联动",
    resource_lookup: "资源检索",
  };
  return labels[action ?? ""] ?? action ?? "Agent 执行";
}

function knownLight(value?: string | null): string | null {
  const light = String(value ?? "").toLowerCase();
  return light === "red" || light === "yellow" || light === "green" || light === "off" ? light : null;
}

function lightLabel(value?: string | null): string {
  const labels: Record<string, string> = {
    red: "红灯",
    yellow: "黄灯",
    green: "绿灯",
    off: "关闭",
    unknown: "未知",
  };
  return labels[String(value ?? "unknown").toLowerCase()] ?? String(value ?? "未知");
}

function lightModeLabel(value?: string | null): string {
  const labels: Record<string, string> = {
    steady: "常亮",
    blink: "闪烁",
    flash: "爆闪",
    sound: "声警报",
  };
  return labels[String(value ?? "").toLowerCase()] ?? String(value ?? "");
}

function historySuccessValue(item: HistoryItem): boolean | null {
  const status = String(item.status ?? "").trim().toLowerCase();
  if (!status) {
    return null;
  }
  if (/^(success|ok|done|completed|passed)$/.test(status) || status.includes("success")) {
    return true;
  }
  if (/fail|error|timeout|cancel/.test(status)) {
    return false;
  }
  return null;
}

function buildKeySentence(response: ChatResponse, fallback: string): string {
  const result = firstToolResult(response);
  const action = String(result.action ?? response.intent ?? "");
  const isMock = response.is_mock === true || result.port === "SIM" || result.sensor_port === "SIM" || result.light_port === "SIM";
  const mockSuffix = isMock ? "（模拟数据）" : "";
  const temperature = numberText(result.temperature_c ?? result.temperature ?? response.state?.temperature);
  const humidity = numberText(result.humidity_rh ?? result.humidity ?? response.state?.humidity);
  const light = String(result.light ?? result.color ?? response.state?.light ?? "");
  const mode = String(result.mode ?? "");
  const count = Number(result.count ?? result.times ?? 0);
  const threshold = numberText(result.threshold_c ?? result.threshold);
  const alarm = result.alarm === true || response.state?.alarm === "triggered";
  const request = String(response.summary ?? "");

  if (action === "read" || response.intent === "read") {
    if (/湿度/.test(request) && !/温度|温湿度/.test(request) && humidity !== null) {
      return `当前湿度 ${humidity}%RH${mockSuffix}。`;
    }
    if (/温度|多少度|几度/.test(request) && !/湿度|温湿度/.test(request) && temperature !== null) {
      return `当前温度 ${temperature}°C${mockSuffix}。`;
    }
    if (temperature !== null && humidity !== null) {
      return `当前温度 ${temperature}°C，湿度 ${humidity}%RH${mockSuffix}。`;
    }
    if (temperature !== null) {
      return `当前温度 ${temperature}°C${mockSuffix}。`;
    }
    if (humidity !== null) {
      return `当前湿度 ${humidity}%RH${mockSuffix}。`;
    }
  }

  if (action === "light" || response.intent === "light") {
    if (mode === "blink" || mode === "flash") {
      return `${lightLabel(light)}已${mode === "flash" ? "报警闪烁" : `闪烁 ${count || "--"} 次`}${mockSuffix}。`;
    }
    if (light === "off") {
      return `三色灯已关闭${mockSuffix}。`;
    }
    if (light) {
      return `三色灯已变为${lightLabel(light)}${mockSuffix}。`;
    }
  }

  if (action === "link" || response.intent === "link") {
    const comparison = temperature !== null && threshold !== null ? `当前温度 ${temperature}°C ${Number(temperature) > Number(threshold) ? "高于" : "未超过"} ${threshold}°C` : "温度联动已执行";
    const actionText = alarm ? `${lightLabel(light)}并触发警报` : light ? `切换为${lightLabel(light)}` : "完成动作";
    return `${comparison}，已执行${actionText}${mockSuffix}。`;
  }

  const firstLine = fallback.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
  return firstLine ?? "Agent 已返回执行结果。";
}

export class IndustrialBoardApp extends LitElement {
  static properties = {
    command: { state: true },
    hardwareMode: { state: true },
    loading: { state: true },
    status: { state: true },
    messages: { state: true },
    lastResponse: { state: true },
    selectedEvidenceTab: { state: true },
    sessionId: { state: true },
    sessions: { state: true },
    sessionLoading: { state: true },
    layoutSizes: { state: true },
    draggingPane: { state: true },
    plannerMode: { state: true },
    lastError: { state: true },
    llmHealth: { state: true },
    voiceRecording: { state: true },
    voiceBusy: { state: true },
    voiceError: { state: true },
  };

  private declare command: string;
  private declare hardwareMode: string;
  private declare loading: boolean;
  private declare status: StatusResponse | null;
  private declare messages: ChatMessage[];
  private declare lastResponse: ChatResponse | null;
  private declare selectedEvidenceTab: "json" | "tools" | "resources" | "code" | "prompt" | "skill";
  private declare sessionId: string;
  private declare sessions: WebSession[];
  private declare sessionLoading: boolean;
  private declare layoutSizes: LayoutSizes;
  private declare draggingPane: DragPane;
  private declare plannerMode: PlannerMode;
  private declare lastError: string;
  private declare llmHealth: LlmHealthResponse | null;
  private declare voiceRecording: boolean;
  private declare voiceBusy: boolean;
  private declare voiceError: string;

  private statusTimer: number | null = null;
  private healthTimer: number | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private voiceChunks: Blob[] = [];
  private voiceStream: MediaStream | null = null;
  private voiceStartedAt = 0;

  constructor() {
    super();
    this.command = "";
    this.hardwareMode = "remote";
    this.loading = false;
    this.status = null;
    this.messages = [welcomeMessage()];
    this.lastResponse = null;
    this.selectedEvidenceTab = "json";
    this.sessionId = loadStoredSessionId();
    this.sessions = [];
    this.sessionLoading = false;
    this.layoutSizes = loadLayout();
    this.draggingPane = null;
    this.plannerMode = "idle";
    this.lastError = "";
    this.llmHealth = null;
    this.voiceRecording = false;
    this.voiceBusy = false;
    this.voiceError = "";
  }

  static styles = css`
    :host {
      position: fixed;
      inset: 0;
      display: block;
      width: 100vw;
      height: 100dvh;
      overflow: hidden;
      color: #d8e0e7;
      background:
        linear-gradient(90deg, rgba(255, 255, 255, 0.025) 1px, transparent 1px),
        linear-gradient(0deg, rgba(255, 255, 255, 0.025) 1px, transparent 1px),
        #0b0f14;
      background-size: 32px 32px;
      font-family:
        Inter,
        ui-sans-serif,
        system-ui,
        -apple-system,
        BlinkMacSystemFont,
        "Segoe UI",
        sans-serif;
      --console-border: rgba(121, 142, 162, 0.22);
      --console-border-strong: rgba(159, 176, 193, 0.32);
      --console-panel: rgba(17, 23, 31, 0.96);
      --console-panel-alt: rgba(14, 19, 26, 0.96);
      --console-rail: rgba(11, 15, 20, 0.96);
      --console-muted: #84909b;
      --console-text: #d8e0e7;
      --console-strong: #f3f7fa;
      --console-green: #31d07a;
      --console-red: #ff5d5d;
      --console-yellow: #f0b84f;
      --console-cyan: #5ec8e5;
      --console-blue: #75a7ff;
    }

    * {
      box-sizing: border-box;
    }

    .shell {
      width: 100%;
      height: 100%;
      min-width: 1024px;
      min-height: 640px;
      display: grid;
      grid-template-rows: 54px minmax(0, 1fr);
      overflow: hidden;
    }

    header {
      min-width: 0;
      display: grid;
      grid-template-columns: minmax(280px, 1fr) auto;
      align-items: center;
      gap: 18px;
      padding: 0 18px;
      border-bottom: 1px solid var(--console-border);
      background: rgba(8, 12, 17, 0.98);
    }

    .brand {
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .mark {
      width: 28px;
      height: 28px;
      border: 1px solid rgba(94, 200, 229, 0.5);
      border-radius: 6px;
      display: grid;
      place-items: center;
      color: var(--console-cyan);
      background: rgba(94, 200, 229, 0.12);
      font-weight: 800;
      font-size: 14px;
    }

    h1,
    h2,
    h3,
    p {
      margin: 0;
    }

    h1 {
      color: var(--console-strong);
      font-size: 16px;
      line-height: 1.2;
      font-weight: 760;
    }

    .subtitle {
      margin-top: 2px;
      color: var(--console-muted);
      font-size: 12px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .top-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      min-width: 0;
    }

    .pill {
      min-height: 28px;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      border: 1px solid var(--console-border);
      border-radius: 999px;
      padding: 0 10px;
      color: var(--console-text);
      background: rgba(255, 255, 255, 0.035);
      font-size: 12px;
      white-space: nowrap;
    }

    .pill[data-state="ok"] {
      border-color: rgba(49, 208, 122, 0.42);
      color: #a6f4c5;
      background: rgba(49, 208, 122, 0.1);
    }

    .pill[data-state="warn"] {
      border-color: rgba(240, 184, 79, 0.48);
      color: #ffe0a4;
      background: rgba(240, 184, 79, 0.1);
    }

    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: currentColor;
      box-shadow: 0 0 12px currentColor;
    }

    .console-body {
      min-height: 0;
      min-width: 0;
      display: grid;
      grid-template-columns: var(--left-pane-width) 8px minmax(0, 1fr) 8px var(--right-pane-width);
      overflow: hidden;
    }

    .pane {
      min-width: 0;
      min-height: 0;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      overflow: hidden;
      border-right: 1px solid var(--console-border);
      background: var(--console-rail);
    }

    .pane.right {
      border-right: 0;
      border-left: 1px solid var(--console-border);
      background: rgba(12, 17, 23, 0.98);
    }

    .pane-head,
    .panel-head {
      min-height: 44px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 0 14px;
      border-bottom: 1px solid var(--console-border);
      background: rgba(255, 255, 255, 0.025);
    }

    .pane-title,
    .panel-title {
      color: var(--console-strong);
      font-size: 12px;
      font-weight: 760;
      text-transform: uppercase;
    }

    .pane-subtitle,
    .panel-subtitle {
      color: var(--console-muted);
      font-size: 11px;
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    }

    .pane-scroll,
    .panel-body,
    .messages,
    .evidence-body {
      min-height: 0;
      overflow: auto;
      overscroll-behavior: contain;
      scrollbar-color: rgba(132, 144, 155, 0.42) transparent;
    }

    .pane-scroll {
      padding: 12px;
    }

    .control-group {
      display: grid;
      gap: 8px;
      margin-bottom: 18px;
    }

    .starter-panel {
      min-width: 0;
      border-bottom: 1px solid var(--console-border);
      padding: 12px 14px 14px;
      background: rgba(8, 12, 17, 0.72);
    }

    .starter-head {
      min-width: 0;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 210px;
      gap: 12px;
      align-items: end;
      margin-bottom: 10px;
    }

    .starter-title {
      color: var(--console-strong);
      font-size: 12px;
      font-weight: 760;
      text-transform: uppercase;
    }

    .starter-subtitle {
      margin-top: 3px;
      color: var(--console-muted);
      font-size: 11px;
    }

    .starter-grid {
      min-width: 0;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }

    .quick-section {
      display: grid;
      gap: 7px;
    }

    .quick-section-title {
      color: var(--console-muted);
      font-size: 10px;
      font-weight: 780;
      letter-spacing: 0;
      text-transform: uppercase;
    }

    label {
      color: var(--console-muted);
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
    }

    select,
    input,
    textarea,
    button {
      font: inherit;
    }

    select,
    .quick-button,
    .tab-button,
    .icon-button {
      width: 100%;
      border: 1px solid var(--console-border);
      border-radius: 6px;
      color: var(--console-text);
      background: rgba(255, 255, 255, 0.035);
    }

    select {
      height: 36px;
      padding: 0 10px;
      outline: none;
    }

    .quick-button {
      min-height: 34px;
      text-align: left;
      padding: 0 10px;
      cursor: pointer;
      transition:
        border-color 120ms ease,
        background 120ms ease;
    }

    .quick-button:hover,
    .tab-button:hover,
    .icon-button:hover {
      border-color: var(--console-border-strong);
      background: rgba(255, 255, 255, 0.07);
    }

    .quick-button.danger {
      color: #ffc4c4;
      border-color: rgba(255, 93, 93, 0.38);
    }

    .session-list {
      display: grid;
      gap: 8px;
    }

    .new-chat-button {
      width: 100%;
      min-height: 34px;
      margin-bottom: 10px;
      border: 1px solid rgba(94, 200, 229, 0.34);
      border-radius: 6px;
      color: var(--console-strong);
      background: rgba(94, 200, 229, 0.09);
      cursor: pointer;
      font-weight: 760;
      text-align: left;
      padding: 0 10px;
    }

    .new-chat-button:hover:not(:disabled) {
      border-color: rgba(94, 200, 229, 0.58);
      background: rgba(94, 200, 229, 0.15);
    }

    .new-chat-button:disabled {
      cursor: not-allowed;
      opacity: 0.62;
    }

    .session-summary {
      min-width: 0;
      display: grid;
      gap: 8px;
      margin-bottom: 12px;
      padding-bottom: 12px;
      border-bottom: 1px solid rgba(121, 142, 162, 0.14);
    }

    .session-current {
      min-width: 0;
      display: grid;
      gap: 4px;
      border: 1px solid rgba(121, 142, 162, 0.14);
      border-radius: 7px;
      padding: 9px;
      background: rgba(94, 200, 229, 0.055);
    }

    .session-row {
      width: 100%;
      min-width: 0;
      border: 1px solid rgba(121, 142, 162, 0.14);
      border-radius: 7px;
      padding: 9px;
      text-align: left;
      color: var(--console-text);
      background: rgba(255, 255, 255, 0.028);
      cursor: pointer;
    }

    .session-row:hover:not(:disabled) {
      border-color: var(--console-border-strong);
      background: rgba(255, 255, 255, 0.055);
    }

    .session-row.active {
      border-color: rgba(94, 200, 229, 0.5);
      background: rgba(94, 200, 229, 0.1);
    }

    .session-row:disabled {
      cursor: default;
      opacity: 1;
    }

    .session-row-title {
      display: block;
      color: var(--console-strong);
      font-size: 12px;
      font-weight: 760;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .session-row-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 6px;
      color: var(--console-muted);
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 10px;
    }

    .session-current strong {
      color: var(--console-strong);
      font-size: 12px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .session-current span {
      color: var(--console-muted);
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 10px;
    }

    .session-recents {
      display: grid;
      gap: 6px;
    }

    .session-chip {
      width: 100%;
      min-width: 0;
      min-height: 30px;
      border: 1px solid rgba(121, 142, 162, 0.14);
      border-radius: 6px;
      padding: 0 8px;
      color: var(--console-muted);
      background: rgba(255, 255, 255, 0.025);
      cursor: pointer;
      font-size: 11px;
      text-align: left;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .session-chip.active {
      color: #dff8ff;
      border-color: rgba(94, 200, 229, 0.42);
      background: rgba(94, 200, 229, 0.11);
    }

    .session-chip:hover:not(:disabled) {
      border-color: var(--console-border-strong);
      background: rgba(255, 255, 255, 0.06);
    }

    .session-chip:disabled {
      cursor: not-allowed;
      opacity: 0.62;
    }

    .drag-handle {
      min-width: 8px;
      min-height: 0;
      background:
        linear-gradient(90deg, transparent 0 3px, rgba(121, 142, 162, 0.22) 3px 5px, transparent 5px 8px),
        rgba(9, 13, 18, 0.95);
      cursor: col-resize;
      touch-action: none;
    }

    .drag-handle.horizontal {
      min-height: 8px;
      min-width: 0;
      background:
        linear-gradient(0deg, transparent 0 3px, rgba(121, 142, 162, 0.22) 3px 5px, transparent 5px 8px),
        rgba(9, 13, 18, 0.95);
      cursor: row-resize;
    }

    .drag-handle:hover,
    .drag-handle.active {
      background-color: rgba(31, 48, 62, 0.98);
    }

    .workbench {
      min-width: 0;
      min-height: 0;
      display: grid;
      grid-template-rows: 92px minmax(0, 1fr);
      overflow: hidden;
      background: rgba(9, 13, 18, 0.92);
    }

    .status-strip {
      min-width: 0;
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 1px;
      border-bottom: 1px solid var(--console-border);
      background: var(--console-border);
    }

    .metric {
      min-width: 0;
      display: grid;
      align-content: center;
      gap: 4px;
      padding: 14px;
      background: rgba(15, 22, 30, 0.98);
    }

    .metric-label {
      color: var(--console-muted);
      font-size: 11px;
      font-weight: 760;
      text-transform: uppercase;
    }

    .metric-value {
      color: var(--console-strong);
      font-size: 22px;
      font-weight: 780;
      line-height: 1;
      white-space: nowrap;
    }

    .metric-value.small {
      font-size: 16px;
    }

    .metric-meta {
      color: var(--console-muted);
      font-size: 11px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .workbench-body {
      min-height: 0;
      min-width: 0;
      display: grid;
      grid-template-rows: minmax(0, 1fr);
      overflow: hidden;
    }

    .chat-panel,
    .right-stack > section {
      min-width: 0;
      min-height: 0;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      overflow: hidden;
      background: var(--console-panel);
      border-bottom: 1px solid var(--console-border);
    }

    .chat-panel {
      border-bottom: 0;
      grid-template-rows: auto minmax(0, 1fr) auto;
    }

    .chat-panel.with-starter {
      grid-template-rows: auto auto minmax(0, 1fr) auto;
    }

    .panel-body {
      padding: 12px;
    }

    .messages {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .message {
      width: min(900px, 100%);
      max-width: 100%;
      flex: 0 0 auto;
      border: 1px solid var(--console-border);
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.035);
      overflow: hidden;
    }

    .message.agent {
      width: min(1120px, 100%);
      align-self: flex-start;
    }

    .message.user {
      width: fit-content;
      min-width: min(280px, 100%);
      max-width: min(680px, 92%);
      align-self: flex-end;
      border-color: rgba(117, 167, 255, 0.34);
      background: rgba(117, 167, 255, 0.09);
    }

    .message.system {
      align-self: flex-start;
      border-color: rgba(94, 200, 229, 0.28);
      background: rgba(94, 200, 229, 0.07);
    }

    .message-head {
      min-width: 0;
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding: 9px 11px;
      color: var(--console-muted);
      border-bottom: 1px solid rgba(121, 142, 162, 0.16);
      font-size: 11px;
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    }

    .message-head span:first-child {
      flex: 0 0 auto;
    }

    .message-head span:last-child {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .message-text {
      padding: 11px;
      white-space: pre-wrap;
      color: var(--console-text);
      font-size: 13px;
      line-height: 1.55;
      overflow-wrap: anywhere;
    }

    .message-text.full {
      padding: 12px;
      border-bottom: 1px solid rgba(121, 142, 162, 0.14);
      background: rgba(0, 0, 0, 0.12);
    }

    .message-focus {
      margin: 0;
      padding: 13px 14px;
      color: #f4fbff;
      background: linear-gradient(90deg, rgba(94, 200, 229, 0.16), rgba(166, 244, 197, 0.075));
      border-bottom: 1px solid rgba(94, 200, 229, 0.22);
      font-size: 16px;
      font-weight: 780;
      line-height: 1.45;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .message-error-note {
      padding: 9px 14px;
      border-top: 1px solid rgba(255, 93, 93, 0.18);
      color: #ffc4c4;
      background: rgba(255, 93, 93, 0.055);
      font-size: 12px;
      line-height: 1.45;
    }

    .message-expand {
      min-width: 0;
      border-top: 1px solid rgba(121, 142, 162, 0.12);
    }

    .message-expand summary {
      min-width: 0;
      min-height: 38px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 0 12px;
      color: var(--console-text);
      cursor: pointer;
      list-style: none;
      background: rgba(255, 255, 255, 0.022);
      font-size: 12px;
      font-weight: 760;
    }

    .message-expand summary::-webkit-details-marker {
      display: none;
    }

    .message-expand summary:hover {
      background: rgba(255, 255, 255, 0.055);
    }

    .message-expand summary span:last-child {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--console-muted);
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 10px;
      font-weight: 500;
    }

    .message-expand[open] summary {
      border-bottom: 1px solid rgba(121, 142, 162, 0.16);
    }

    .message-expanded-body {
      max-height: min(680px, 68dvh);
      overflow: auto;
      overscroll-behavior: contain;
    }

    .message-details {
      border-top: 0;
      padding: 10px 11px 12px;
      display: grid;
      gap: 9px;
    }

    .detail-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
    }

    .detail {
      min-width: 0;
      border: 1px solid rgba(121, 142, 162, 0.14);
      border-radius: 6px;
      padding: 8px;
      background: rgba(0, 0, 0, 0.15);
    }

    .detail span {
      display: block;
      color: var(--console-muted);
      font-size: 10px;
      font-weight: 760;
      text-transform: uppercase;
    }

    .detail strong {
      display: block;
      margin-top: 5px;
      color: var(--console-strong);
      font-size: 12px;
      line-height: 1.35;
      overflow-wrap: anywhere;
    }

    .tool-call {
      border: 1px solid rgba(121, 142, 162, 0.16);
      border-radius: 6px;
      overflow: hidden;
      background: rgba(0, 0, 0, 0.16);
    }

    .tool-call header {
      min-height: 34px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 9px;
      border-bottom: 1px solid rgba(121, 142, 162, 0.14);
      background: rgba(255, 255, 255, 0.025);
      color: var(--console-strong);
      font-size: 12px;
    }

    .code-block {
      max-height: 280px;
      overflow: auto;
      margin: 0;
      padding: 10px;
      color: #b9c7d1;
      background: rgba(0, 0, 0, 0.28);
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 11px;
      line-height: 1.48;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .json-viewer {
      min-width: 0;
      display: grid;
      gap: 8px;
    }

    .json-toolbar {
      min-width: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      border: 1px solid rgba(121, 142, 162, 0.16);
      border-radius: 8px;
      padding: 8px 10px;
      background: rgba(94, 200, 229, 0.055);
    }

    .json-toolbar strong {
      min-width: 0;
      color: var(--console-strong);
      font-size: 12px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .json-toolbar span {
      flex: 0 0 auto;
      color: var(--console-muted);
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 10px;
    }

    .json-tree {
      min-width: 0;
      max-height: 360px;
      overflow: auto;
      border: 1px solid rgba(121, 142, 162, 0.16);
      border-radius: 8px;
      padding: 7px;
      background: rgba(0, 0, 0, 0.18);
    }

    .json-node {
      min-width: 0;
    }

    .json-node + .json-node {
      margin-top: 3px;
    }

    .json-node details {
      min-width: 0;
    }

    .json-node summary {
      min-height: 28px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 8px;
      border-radius: 6px;
      padding: 0 8px;
      color: var(--console-text);
      cursor: pointer;
      list-style: none;
    }

    .json-node summary::-webkit-details-marker {
      display: none;
    }

    .json-node summary:hover {
      background: rgba(255, 255, 255, 0.055);
    }

    .json-branch-label,
    .json-leaf {
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 7px;
    }

    .json-key {
      min-width: 0;
      color: var(--console-strong);
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 11px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .json-badge {
      flex: 0 0 auto;
      border: 1px solid rgba(121, 142, 162, 0.2);
      border-radius: 999px;
      padding: 2px 7px;
      color: var(--console-muted);
      background: rgba(255, 255, 255, 0.035);
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 10px;
    }

    .json-preview {
      min-width: 0;
      color: var(--console-muted);
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 10px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .json-children {
      margin: 3px 0 3px 14px;
      padding-left: 10px;
      border-left: 1px solid rgba(121, 142, 162, 0.16);
    }

    .json-leaf {
      min-height: 28px;
      border-radius: 6px;
      padding: 0 8px;
    }

    .json-leaf:hover {
      background: rgba(255, 255, 255, 0.04);
    }

    .json-value {
      min-width: 0;
      color: #b9c7d1;
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 11px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .json-kind-string {
      color: #a6f4c5;
    }

    .json-kind-number {
      color: #ffe0a4;
    }

    .json-kind-boolean {
      color: #9fc0ff;
    }

    .json-kind-null,
    .json-kind-empty {
      color: var(--console-muted);
    }

    .json-truncated {
      margin: 4px 0 0 8px;
      color: var(--console-muted);
      font-size: 11px;
    }

    .chat-evidence-grid {
      min-width: 0;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(300px, 0.95fr);
      gap: 9px;
    }

    .inline-panel {
      min-width: 0;
      border: 1px solid rgba(121, 142, 162, 0.16);
      border-radius: 6px;
      overflow: hidden;
      background: rgba(0, 0, 0, 0.16);
    }

    .inline-panel-head {
      min-height: 32px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 0 9px;
      border-bottom: 1px solid rgba(121, 142, 162, 0.14);
      color: var(--console-strong);
      background: rgba(255, 255, 255, 0.025);
      font-size: 12px;
      font-weight: 730;
    }

    .inline-panel-head span:last-child {
      color: var(--console-muted);
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 10px;
      font-weight: 500;
    }

    .inline-flow {
      min-width: 0;
      display: grid;
      grid-template-columns: repeat(5, minmax(84px, 1fr));
      gap: 7px;
      padding: 9px;
      overflow-x: auto;
    }

    .inline-node {
      min-width: 84px;
      border: 1px solid rgba(121, 142, 162, 0.16);
      border-radius: 6px;
      padding: 8px;
      background: rgba(255, 255, 255, 0.032);
      position: relative;
    }

    .inline-node:not(:last-child)::after {
      content: "";
      position: absolute;
      top: 50%;
      right: -8px;
      width: 8px;
      height: 1px;
      background: rgba(94, 200, 229, 0.4);
    }

    .inline-node strong {
      display: block;
      color: var(--console-strong);
      font-size: 11px;
      white-space: nowrap;
    }

    .inline-node span {
      display: block;
      margin-top: 5px;
      color: var(--console-muted);
      font-size: 10px;
      line-height: 1.4;
    }

    .inline-timeline {
      max-height: 250px;
      overflow: auto;
      padding: 3px 9px 7px;
    }

    .inline-timeline-row {
      display: grid;
      grid-template-columns: 16px minmax(0, 1fr) auto;
      gap: 8px;
      align-items: start;
      padding: 8px 0;
      border-bottom: 1px solid rgba(121, 142, 162, 0.1);
    }

    .inline-timeline-row:last-child {
      border-bottom: 0;
    }

    .inline-timeline-title {
      color: var(--console-strong);
      font-size: 11px;
      font-weight: 720;
    }

    .inline-timeline-meta,
    .inline-timeline-delta {
      color: var(--console-muted);
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 10px;
    }

    .llm-health-panel {
      min-width: 0;
      display: grid;
      gap: 8px;
      margin-top: 12px;
    }

    .health-grid,
    .history-stats {
      min-width: 0;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }

    .health-cell,
    .history-card {
      min-width: 0;
      border: 1px solid rgba(121, 142, 162, 0.16);
      border-radius: 6px;
      padding: 9px;
      background: rgba(255, 255, 255, 0.032);
      overflow: hidden;
    }

    .health-cell[data-state="ok"],
    .history-card[data-state="ok"] {
      border-color: rgba(49, 208, 122, 0.32);
      background: rgba(49, 208, 122, 0.07);
    }

    .health-cell[data-state="warn"],
    .history-card[data-state="warn"] {
      border-color: rgba(240, 184, 79, 0.34);
      background: rgba(240, 184, 79, 0.07);
    }

    .health-cell span,
    .history-card span {
      display: block;
      color: var(--console-muted);
      font-size: 10px;
      font-weight: 760;
      text-transform: uppercase;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .health-cell strong,
    .history-card strong {
      display: block;
      margin-top: 5px;
      color: var(--console-strong);
      font-size: 13px;
      line-height: 1.25;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .health-cell small,
    .history-card small {
      display: block;
      margin-top: 5px;
      color: var(--console-muted);
      font-size: 10px;
      line-height: 1.35;
      overflow-wrap: anywhere;
    }

    .health-error,
    .voice-note {
      min-width: 0;
      border: 1px solid rgba(255, 93, 93, 0.26);
      border-radius: 6px;
      padding: 8px 10px;
      color: #ffc4c4;
      background: rgba(255, 93, 93, 0.065);
      font-size: 11px;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }

    .history-stats {
      margin-bottom: 10px;
    }

    .composer {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 112px 112px;
      gap: 10px;
      padding: 12px 14px;
      border-top: 1px solid var(--console-border);
      background: rgba(8, 12, 17, 0.96);
    }

    textarea {
      width: 100%;
      min-height: 44px;
      max-height: 96px;
      resize: none;
      border: 1px solid var(--console-border);
      border-radius: 6px;
      color: var(--console-strong);
      background: rgba(255, 255, 255, 0.045);
      outline: none;
      padding: 11px 12px;
      line-height: 1.45;
    }

    textarea:focus {
      border-color: rgba(94, 200, 229, 0.55);
      box-shadow: 0 0 0 2px rgba(94, 200, 229, 0.12);
    }

    .send {
      border: 0;
      border-radius: 6px;
      color: #041014;
      background: #7bd7ef;
      font-weight: 780;
      cursor: pointer;
    }

    .send:disabled {
      cursor: not-allowed;
      color: #94a3ad;
      background: rgba(255, 255, 255, 0.08);
    }

    .voice-button {
      border: 1px solid var(--console-border);
      border-radius: 6px;
      color: var(--console-text);
      background: rgba(255, 255, 255, 0.035);
      font-weight: 760;
      cursor: pointer;
      min-width: 0;
    }

    .voice-button:hover:not(:disabled) {
      border-color: var(--console-border-strong);
      background: rgba(255, 255, 255, 0.07);
    }

    .voice-button.recording {
      border-color: rgba(255, 93, 93, 0.52);
      color: #ffc4c4;
      background: rgba(255, 93, 93, 0.1);
    }

    .voice-button:disabled {
      cursor: not-allowed;
      opacity: 0.62;
    }

    .timeline-item {
      display: grid;
      grid-template-columns: 18px minmax(0, 1fr) auto;
      gap: 10px;
      padding: 12px 0;
      border-bottom: 1px solid rgba(121, 142, 162, 0.12);
    }

    .timeline-dot {
      width: 10px;
      height: 10px;
      margin-top: 4px;
      border-radius: 50%;
      background: var(--console-green);
      box-shadow: 0 0 16px rgba(49, 208, 122, 0.48);
    }

    .timeline-dot.failed {
      background: var(--console-red);
      box-shadow: 0 0 16px rgba(255, 93, 93, 0.42);
    }

    .timeline-main {
      min-width: 0;
      display: grid;
      gap: 4px;
    }

    .timeline-title {
      color: var(--console-strong);
      font-size: 13px;
      font-weight: 730;
    }

    .timeline-meta,
    .timeline-delta {
      color: var(--console-muted);
      font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 11px;
    }

    .right-stack {
      min-height: 0;
      display: grid;
      grid-template-rows: 300px 1fr;
      gap: 1px;
      overflow: hidden;
      background: var(--console-border);
    }

    .history-list {
      display: grid;
      gap: 1px;
      background: rgba(121, 142, 162, 0.11);
    }

    .history-row {
      display: grid;
      grid-template-columns: 56px minmax(0, 1fr) auto;
      align-items: center;
      gap: 8px;
      padding: 9px 10px;
      background: rgba(12, 17, 23, 0.98);
    }

    .history-row strong {
      min-width: 0;
      color: var(--console-text);
      font-size: 12px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .history-row span {
      color: var(--console-muted);
      font-size: 11px;
      white-space: nowrap;
    }

    .evidence-tabs {
      display: flex;
      gap: 6px;
      padding: 10px;
      border-bottom: 1px solid var(--console-border);
      overflow-x: auto;
    }

    .tab-button {
      flex: 1 0 86px;
      min-height: 34px;
      padding: 0 8px;
      cursor: pointer;
      color: var(--console-muted);
      font-size: 11px;
    }

    .tab-button.active {
      color: #041014;
      border-color: #7bd7ef;
      background: #7bd7ef;
      font-weight: 780;
    }

    .evidence-body {
      padding: 12px;
    }

    .diagnostic {
      border: 1px solid rgba(240, 184, 79, 0.24);
      border-radius: 8px;
      padding: 10px;
      background: rgba(240, 184, 79, 0.06);
      display: grid;
      gap: 5px;
    }

    .diagnostic + .diagnostic {
      margin-top: 8px;
    }

    .diagnostic strong {
      color: #ffe0a4;
      font-size: 12px;
    }

    .diagnostic span {
      color: var(--console-muted);
      font-size: 11px;
      line-height: 1.5;
    }

    .trend {
      width: 100%;
      height: 82px;
      border: 1px solid rgba(121, 142, 162, 0.16);
      border-radius: 8px;
      background: rgba(0, 0, 0, 0.18);
      margin-bottom: 10px;
    }

    .empty {
      height: 100%;
      display: grid;
      place-items: center;
      color: var(--console-muted);
      font-size: 12px;
      text-align: center;
      padding: 18px;
    }

    .error-banner {
      margin: 10px 0 0;
      border: 1px solid rgba(255, 93, 93, 0.35);
      border-radius: 8px;
      padding: 10px;
      color: #ffc4c4;
      background: rgba(255, 93, 93, 0.08);
      font-size: 12px;
      line-height: 1.45;
    }

    .transport-note {
      border-top: 1px solid rgba(255, 93, 93, 0.18);
      padding: 8px 14px;
      color: #ffc4c4;
      background: rgba(255, 93, 93, 0.055);
      font-size: 12px;
      line-height: 1.4;
    }

    @media (max-width: 1180px) {
      .shell {
        min-width: 760px;
      }

      .console-body {
        grid-template-columns: 220px 8px minmax(0, 1fr);
      }

      .right,
      .drag-right {
        display: none;
      }

      .status-strip {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .workbench {
        grid-template-rows: 184px minmax(0, 1fr);
      }

      .chat-evidence-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    @media (max-width: 760px) {
      :host {
        position: static;
        min-height: 100dvh;
        overflow: auto;
      }

      .shell {
        min-width: 0;
        min-height: 0;
        height: auto;
        grid-template-rows: auto auto;
      }

      header {
        grid-template-columns: minmax(0, 1fr);
        align-items: start;
        padding: 12px;
      }

      .top-actions {
        justify-content: flex-start;
        flex-wrap: wrap;
      }

      .console-body {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        overflow: visible;
      }

      .pane,
      .pane.right,
      .workbench {
        min-height: 0;
        border: 0;
      }

      .pane.right {
        display: grid;
      }

      .drag-handle,
      .drag-right {
        display: none;
      }

      .pane-scroll,
      .panel-body,
      .messages,
      .evidence-body {
        max-height: none;
        overflow: visible;
      }

      .workbench {
        grid-template-rows: auto auto;
      }

      .workbench-body {
        grid-template-rows: minmax(0, 1fr);
        overflow: visible;
      }

      .status-strip,
      .detail-grid,
      .health-grid,
      .history-stats {
        grid-template-columns: minmax(0, 1fr);
      }

      .starter-head,
      .starter-grid {
        grid-template-columns: minmax(0, 1fr);
      }

      .chat-panel {
        min-height: 520px;
      }

      .message,
      .message.agent {
        width: 100%;
      }

      .composer {
        grid-template-columns: minmax(0, 1fr);
      }

      .send,
      .voice-button,
      .tab-button,
      .quick-button,
      select {
        min-height: 44px;
      }

      .right-stack {
        grid-template-rows: auto auto;
        overflow: visible;
      }

      .json-tree,
      .code-block {
        max-height: 420px;
      }
    }
  `;

  connectedCallback(): void {
    super.connectedCallback();
    void this.restoreSession();
    void this.refreshStatus();
    void this.refreshLlmHealth();
    this.statusTimer = window.setInterval(() => void this.refreshStatus(), 3500);
    this.healthTimer = window.setInterval(() => void this.refreshLlmHealth(), 20000);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this.statusTimer !== null) {
      window.clearInterval(this.statusTimer);
    }
    if (this.healthTimer !== null) {
      window.clearInterval(this.healthTimer);
    }
    this.releaseVoiceCapture();
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
  }

  protected firstUpdated(): void {
    this.scrollMessages();
  }

  protected updated(changed: Map<string, unknown>): void {
    if (changed.has("messages") || changed.has("lastError")) {
      this.scrollMessages();
    }
  }

  private get currentState(): BoardState {
    const statusState = this.status?.state ?? {};
    const responseState = this.lastResponse?.state ?? {};
    const responseLight = knownLight(responseState.light);
    const statusLight = knownLight(statusState.light);
    const responseLightTime = timeMs(responseState.light_source_time ?? (responseLight ? responseState.last_time : null));
    const statusLightTime = timeMs(statusState.light_source_time ?? (statusLight ? statusState.last_time : null));
    const useResponseLight =
      responseLight !== null && (statusLight === null || responseLightTime === null || statusLightTime === null || responseLightTime >= statusLightTime);
    const primaryLightState = useResponseLight ? responseState : statusState;
    const secondaryLightState = useResponseLight ? statusState : responseState;
    return {
      ...statusState,
      ...responseState,
      temperature: responseState.temperature ?? statusState.temperature ?? this.latestHistoryTemperature,
      humidity: responseState.humidity ?? statusState.humidity ?? this.latestHistoryHumidity,
      light: (useResponseLight ? responseLight : statusLight) ?? responseLight ?? statusLight ?? responseState.light ?? statusState.light ?? null,
      light_mode: primaryLightState.light_mode ?? secondaryLightState.light_mode,
      light_count: primaryLightState.light_count ?? secondaryLightState.light_count,
      light_source_time: primaryLightState.light_source_time ?? secondaryLightState.light_source_time,
      light_source_action: primaryLightState.light_source_action ?? secondaryLightState.light_source_action,
      light_is_mock: primaryLightState.light_is_mock ?? secondaryLightState.light_is_mock,
      sensor_is_mock: responseState.sensor_is_mock ?? statusState.sensor_is_mock,
    };
  }

  private get currentHistory(): HistoryItem[] {
    return this.lastResponse?.history ?? this.status?.history ?? [];
  }

  private get currentTimeline(): TimelineItem[] {
    return this.lastResponse?.timeline ?? this.status?.timeline ?? [];
  }

  private get currentEvidence(): EvidencePayload {
    return this.lastResponse?.evidence ?? this.status?.evidence ?? {};
  }

  private get currentDiagnostics(): DiagnosticItem[] {
    return this.lastResponse?.diagnostics ?? this.status?.diagnostics ?? [];
  }

  private get llmStatus(): LlmStatus {
    return this.lastResponse?.llm ?? this.status?.llm ?? {};
  }

  private get latestHistoryTemperature(): number | null {
    const item = this.currentHistory.find((entry) => typeof entry.temperature === "number");
    return typeof item?.temperature === "number" ? item.temperature : null;
  }

  private get latestHistoryHumidity(): number | null {
    const item = this.currentHistory.find((entry) => typeof entry.humidity === "number");
    return typeof item?.humidity === "number" ? item.humidity : null;
  }

  private get layoutStyle(): Record<string, string> {
    return {
      "--left-pane-width": `${this.layoutSizes.left}px`,
      "--right-pane-width": `${this.layoutSizes.right}px`,
    };
  }

  private async refreshStatus(): Promise<void> {
    try {
      const response = await fetch("/api/status", { cache: "no-store" });
      const payload = await readJsonResponse<StatusResponse>(response);
      this.status = payload;
      if (payload.hardware && this.hardwareMode === "auto") {
        this.hardwareMode = payload.hardware;
      }
    } catch (error) {
      this.lastError = friendlyTransportError(error instanceof Error ? error.message : String(error));
    }
  }

  private async refreshLlmHealth(): Promise<void> {
    try {
      const response = await fetch("/api/llm/health", { cache: "no-store" });
      const payload = await readJsonResponse<LlmHealthResponse>(response);
      this.llmHealth = {
        ...payload,
        ok: payload.ok ?? response.ok,
      };
    } catch (error) {
      this.llmHealth = {
        ok: false,
        error: friendlyTransportError(error instanceof Error ? error.message : String(error)),
      };
    }
  }

  private preferredVoiceMimeType(): string {
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
      return "";
    }
    return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
  }

  private voiceFilenameFor(audio: Blob): string {
    const type = audio.type.toLowerCase();
    if (type.includes("mp4") || type.includes("m4a")) {
      return "voice.m4a";
    }
    if (type.includes("ogg")) {
      return "voice.ogg";
    }
    if (type.includes("wav")) {
      return "voice.wav";
    }
    if (type.includes("mpeg") || type.includes("mp3")) {
      return "voice.mp3";
    }
    return "voice.webm";
  }

  private stopVoiceStream(): void {
    for (const track of this.voiceStream?.getTracks() ?? []) {
      track.stop();
    }
    this.voiceStream = null;
  }

  private releaseVoiceCapture(): void {
    if (this.mediaRecorder) {
      this.mediaRecorder.ondataavailable = null;
      this.mediaRecorder.onstop = null;
      this.mediaRecorder.onerror = null;
      if (this.mediaRecorder.state !== "inactive") {
        try {
          this.mediaRecorder.stop();
        } catch {
          // The recorder may already be stopping; cleanup continues below.
        }
      }
    }
    this.mediaRecorder = null;
    this.voiceChunks = [];
    this.voiceStartedAt = 0;
    this.stopVoiceStream();
    this.voiceRecording = false;
    this.voiceBusy = false;
  }

  private async toggleVoiceRecording(): Promise<void> {
    if (this.voiceRecording) {
      this.stopVoiceRecording();
      return;
    }
    await this.startVoiceRecording();
  }

  private async startVoiceRecording(): Promise<void> {
    if (this.loading || this.voiceBusy) {
      return;
    }
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      this.voiceError = "当前浏览器不支持录音，请继续使用文本输入。";
      return;
    }
    this.voiceError = "";
    this.releaseVoiceCapture();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = this.preferredVoiceMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      this.voiceStream = stream;
      this.voiceChunks = [];
      this.voiceStartedAt = 0;
      this.mediaRecorder = recorder;
      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) {
          this.voiceChunks = [...this.voiceChunks, event.data];
        }
      };
      recorder.onerror = (event: Event) => {
        const message = event instanceof ErrorEvent && event.message ? event.message : "录音设备返回错误。";
        this.voiceError = friendlyTransportError(message);
        this.releaseVoiceCapture();
      };
      recorder.onstop = () => {
        const chunks = this.voiceChunks;
        const type = recorder.mimeType || chunks.find((chunk) => chunk.type)?.type || "audio/webm";
        const durationMs = this.voiceStartedAt > 0 ? performance.now() - this.voiceStartedAt : 0;
        this.voiceRecording = false;
        this.mediaRecorder = null;
        this.voiceChunks = [];
        this.voiceStartedAt = 0;
        this.stopVoiceStream();
        if (durationMs > 0 && durationMs < 700) {
          this.voiceBusy = false;
          this.voiceError = "录音太短，请说完整指令后再停止。";
          return;
        }
        if (chunks.length === 0) {
          this.voiceBusy = false;
          this.voiceError = "没有录到有效音频，请重新点击语音按钮录制。";
          return;
        }
        const audio = new Blob(chunks, { type });
        if (audio.size < 1024) {
          this.voiceBusy = false;
          this.voiceError = "录音太短，请说完整指令后再停止。";
          return;
        }
        void this.transcribeVoiceBlob(audio);
      };
      this.voiceStartedAt = performance.now();
      recorder.start(250);
      this.voiceRecording = true;
    } catch (error) {
      this.releaseVoiceCapture();
      this.voiceError = friendlyTransportError(error instanceof Error ? error.message : String(error));
    }
  }

  private stopVoiceRecording(): void {
    if (!this.mediaRecorder || this.mediaRecorder.state === "inactive") {
      this.voiceRecording = false;
      return;
    }
    this.voiceBusy = true;
    this.voiceRecording = false;
    this.voiceError = "";
    try {
      if (this.mediaRecorder.state === "recording") {
        this.mediaRecorder.requestData();
      }
      this.mediaRecorder.stop();
    } catch (error) {
      this.voiceBusy = false;
      this.voiceError = friendlyTransportError(error instanceof Error ? error.message : String(error));
      this.releaseVoiceCapture();
    }
  }

  private async transcribeVoiceBlob(audio: Blob): Promise<void> {
    this.voiceBusy = true;
    try {
      const response = await fetch(`/api/voice/transcribe?filename=${encodeURIComponent(this.voiceFilenameFor(audio))}`, {
        method: "POST",
        headers: { "content-type": audio.type },
        body: audio,
      });
      const payload = await readJsonResponse<VoiceTranscribeResponse>(response);
      if (!response.ok || payload.ok === false) {
        throw new Error(payload.error ?? `HTTP ${response.status}`);
      }
      const transcript = (payload.transcript ?? "").trim();
      if (!transcript) {
        throw new Error("语音识别没有返回文本，请重新录制或使用文本输入。");
      }
      this.command = transcript;
      this.voiceError = "";
      await this.updateComplete;
      void this.sendCommand();
    } catch (error) {
      this.voiceError = friendlyTransportError(error instanceof Error ? error.message : String(error));
    } finally {
      this.voiceBusy = false;
    }
  }

  private normalizeMessages(messages: SessionResponse["messages"]): ChatMessage[] {
    return (messages ?? [])
      .map((message, index) => {
        const role = message.role === "user" || message.role === "agent" || message.role === "system" ? message.role : "agent";
        const text = typeof message.text === "string" ? message.text : "";
        if (!text.trim()) {
          return null;
        }
        return {
          ...message,
          id: message.id || `${this.sessionId || "session"}-${index}`,
          role,
          text,
          createdAt: message.createdAt || new Date().toISOString(),
        } satisfies ChatMessage;
      })
      .filter((message): message is ChatMessage => message !== null);
  }

  private rememberSession(sessionId: string): void {
    const nextSessionId = sessionId.trim();
    if (!nextSessionId) {
      return;
    }
    this.sessionId = nextSessionId;
    saveStoredSessionId(nextSessionId);
  }

  private mergeSession(session?: WebSession): void {
    if (!session?.session_id) {
      return;
    }
    const existing = this.sessions.filter((item) => item.session_id !== session.session_id);
    this.sessions = [session, ...existing].slice(0, 12);
  }

  private applySession(payload: SessionResponse, options: { resetWhenEmpty?: boolean } = {}): void {
    const nextSessionId = payload.session_id ?? payload.current_session_id ?? payload.session?.session_id ?? payload.current?.session_id ?? "";
    if (nextSessionId) {
      this.rememberSession(nextSessionId);
    }
    if (payload.sessions) {
      this.sessions = payload.sessions;
    }
    this.mergeSession(payload.session ?? payload.current ?? undefined);
    const restoredMessages = this.normalizeMessages(payload.messages);
    if (restoredMessages.length > 0) {
      this.messages = restoredMessages;
      const lastAgent = [...restoredMessages].reverse().find((message) => message.role === "agent" && message.response);
      this.lastResponse = lastAgent?.response ?? this.lastResponse;
      this.plannerMode = this.lastResponse?.planner ?? this.plannerMode;
    } else if (options.resetWhenEmpty) {
      this.messages = [welcomeMessage(this.sessionId)];
    }
  }

  private async fetchSessionPayload(url: string, init?: RequestInit): Promise<SessionResponse> {
    const response = await fetch(url, init);
    const payload = await readJsonResponse<SessionResponse>(response);
    if (!response.ok || payload.ok === false) {
      throw new Error(payload.error ?? `HTTP ${response.status}`);
    }
    return payload;
  }

  private async restoreSession(): Promise<void> {
    if (this.sessionLoading) {
      return;
    }
    this.sessionLoading = true;
    try {
      const query = this.sessionId ? `?session_id=${encodeURIComponent(this.sessionId)}` : "";
      let payload: SessionResponse;
      try {
        payload = await this.fetchSessionPayload(`/api/sessions/current${query}`, { cache: "no-store" });
      } catch {
        payload = await this.fetchSessionPayload(`/api/sessions${query}`, { cache: "no-store" });
      }
      this.lastError = "";
      this.applySession(payload, { resetWhenEmpty: true });
    } catch (error) {
      this.lastError = friendlyTransportError(error instanceof Error ? error.message : String(error));
    } finally {
      this.sessionLoading = false;
    }
  }

  private async createBackendSession(): Promise<SessionResponse> {
    const init: RequestInit = {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hardware: this.hardwareMode, title: "新对话" }),
    };
    try {
      return await this.fetchSessionPayload("/api/session/new", init);
    } catch {
      try {
        return await this.fetchSessionPayload("/api/sessions/new", init);
      } catch {
        return await this.fetchSessionPayload("/api/sessions", init);
      }
    }
  }

  private async ensureSession(): Promise<string> {
    if (this.sessionId.trim()) {
      return this.sessionId.trim();
    }
    const payload = await this.createBackendSession();
    this.applySession(payload);
    if (!this.sessionId.trim()) {
      throw new Error("后端未返回 session_id，无法发送会话消息。");
    }
    return this.sessionId.trim();
  }

  private async switchSession(sessionId: string): Promise<void> {
    if (!sessionId || this.loading || this.sessionLoading || sessionId === this.sessionId) {
      return;
    }
    this.rememberSession(sessionId);
    await this.restoreSession();
  }

  private async newSession(): Promise<void> {
    if (this.loading || this.sessionLoading) {
      return;
    }
    this.lastError = "";
    this.sessionLoading = true;
    try {
      const payload = await this.createBackendSession();
      this.lastResponse = null;
      this.plannerMode = "idle";
      this.command = "";
      this.applySession(payload, { resetWhenEmpty: true });
      if (!this.sessionId.trim()) {
        throw new Error("后端未返回 session_id，无法切换到新对话。");
      }
      this.scrollMessages();
    } catch (error) {
      this.lastError = friendlyTransportError(error instanceof Error ? error.message : String(error));
    } finally {
      this.sessionLoading = false;
    }
  }

  private async sendCommand(): Promise<void> {
    const instruction = this.command.trim();
    if (!instruction || this.loading) {
      return;
    }
    this.loading = true;
    this.lastError = "";
    let sessionId: string;
    try {
      sessionId = await this.ensureSession();
    } catch (error) {
      this.lastError = friendlyTransportError(error instanceof Error ? error.message : String(error));
      this.loading = false;
      return;
    }
    this.command = "";
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      text: instruction,
      createdAt: new Date().toISOString(),
    };
    const pendingMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "agent",
      text: "FusionClaw Agent 正在决策执行链路并准备调用工控工具...",
      createdAt: new Date().toISOString(),
      pending: true,
    };
    this.messages = [...this.messages, userMessage, pendingMessage];

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ instruction, hardware: this.hardwareMode, session_id: sessionId }),
      });
      const payload = await readJsonResponse<ChatResponse>(response);
      this.lastResponse = payload;
      this.plannerMode = payload.planner ?? "idle";
      if (payload.session_id || payload.session?.session_id) {
        this.rememberSession(payload.session_id ?? payload.session?.session_id ?? sessionId);
      }
      const error = response.ok ? "" : friendlyTransportError(payload.error ?? `HTTP ${response.status}`);
      const agentMessage: ChatMessage = {
        id: pendingMessage.id,
        role: "agent",
        text: payload.reply || error || "Agent 没有返回文本。",
        createdAt: new Date().toISOString(),
        response: payload,
        error,
      };
      this.messages = this.messages.map((item) => (item.id === pendingMessage.id ? agentMessage : item));
      if (Array.isArray((payload as ChatResponse & SessionResponse).messages)) {
        this.applySession(payload as ChatResponse & SessionResponse);
      } else if (payload.sessions || payload.session) {
        this.applySession(payload as ChatResponse & SessionResponse);
      }
      if (error) {
        this.lastError = friendlyTransportError(error);
      }
      void this.refreshStatus();
    } catch (error) {
      const message = friendlyTransportError(error instanceof Error ? error.message : String(error));
      this.lastError = message;
      this.messages = this.messages.map((item) =>
        item.id === pendingMessage.id
          ? {
              ...item,
              pending: false,
              text: message,
              error: message,
            }
          : item,
      );
    } finally {
      this.loading = false;
    }
  }

  private useQuickCommand(instruction: string): void {
    this.command = instruction;
    void this.sendCommand();
  }

  private onCommandKeyDown(event: KeyboardEvent): void {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void this.sendCommand();
    }
  }

  private startDrag(pane: Exclude<DragPane, null>, event: PointerEvent): void {
    event.preventDefault();
    this.draggingPane = pane;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.draggingPane) {
      return;
    }
    const next = { ...this.layoutSizes };
    if (this.draggingPane === "left") {
      next.left = clamp(event.clientX, 220, 420);
    } else if (this.draggingPane === "right") {
      next.right = clamp(window.innerWidth - event.clientX, 330, 620);
    }
    this.layoutSizes = next;
  };

  private readonly onPointerUp = (): void => {
    if (!this.draggingPane) {
      return;
    }
    saveLayout(this.layoutSizes);
    this.draggingPane = null;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  };

  private resetLayout(): void {
    this.layoutSizes = DEFAULT_LAYOUT;
    saveLayout(DEFAULT_LAYOUT);
  }

  private get quickSections(): Array<{ title: string; commands: string[] }> {
    return [
      {
        title: "状态读取",
        commands: ["读取当前温湿度", "现在温度多少？", "你能介绍一下这个控制板有哪些硬件模块吗？"],
      },
      {
        title: "灯光控制",
        commands: ["三色灯变红", "三色灯变绿", "绿色闪烁 5 次", "红色闪烁 3 次", "关闭三色灯"],
      },
      {
        title: "联动 / 诊断",
        commands: ["温度超过 25°C 时三色灯变红并触发警报，否则变绿", "JHB100 接线图在哪里", "串口诊断"],
      },
    ];
  }

  private get hasUserMessages(): boolean {
    return this.messages.some((message) => message.role === "user");
  }

  private scrollMessages(): void {
    const scroller = this.renderRoot.querySelector(".messages");
    if (scroller) {
      scroller.scrollTop = scroller.scrollHeight;
    }
  }

  private renderHeader() {
    const llm = this.llmHealth?.llm ?? this.llmStatus;
    const llmState = this.llmHealth ? (this.llmHealth.ok ? "ok" : "warn") : llm.configured ? "ok" : "warn";
    const llmLabel = this.llmHealth ? (this.llmHealth.ok ? "健康" : "异常") : llm.configured ? llm.model : "未配置";
    return html`
      <header>
        <div class="brand">
          <div class="mark">FC</div>
          <div>
            <h1>FusionClaw 工控板 Agent 控制台</h1>
            <p class="subtitle">FusionClaw Control UI · Industrial Board Extension · FusionClaw Agent 决策 + 工具执行证据</p>
          </div>
        </div>
        <div class="top-actions">
          <span class="pill" data-state=${llmState}><span class="dot"></span>LLM ${llmLabel}</span>
          <span class="pill">${decisionModeLabel(this.plannerMode)}</span>
          <span class="pill">${this.hardwareMode} · ${this.currentState.is_mock ? "sim/mock" : "hardware"}</span>
          <button class="icon-button" style="width:auto; min-height:28px; padding:0 10px;" @click=${() => this.resetLayout()}>重置布局</button>
        </div>
      </header>
    `;
  }

  private renderLeftPane() {
    const currentSession = this.sessions.find((session) => session.session_id === this.sessionId);
    const sessionSubtitle = this.sessionLoading
      ? "loading session"
      : this.sessionId
        ? `session ${shortSessionId(this.sessionId)}`
        : `${this.sessions.length} 个会话`;
    return html`
      <aside class="pane">
        <div class="pane-head">
          <div>
            <div class="pane-title">会话</div>
            <div class="pane-subtitle">${sessionSubtitle}</div>
          </div>
          <button class="new-chat-button" style="width:auto; margin:0;" ?disabled=${this.loading || this.sessionLoading} @click=${() => this.newSession()}>
            ${this.sessionLoading ? "处理中" : "新建对话"}
          </button>
        </div>
        <div class="pane-scroll">
          <div class="session-summary">
            <div class="session-current">
              <strong>${currentSession?.title ?? (this.sessionId ? `当前会话 ${shortSessionId(this.sessionId)}` : "等待后端会话")}</strong>
              <span>${this.sessionId || "刷新后将从后端恢复最近会话"}</span>
            </div>
          </div>
          ${this.sessions.length === 0
            ? html`<div class="empty" style="min-height:180px;">暂无会话。新建对话后会在这里显示。</div>`
            : html`
                <div class="session-list" aria-label="会话列表">
                  ${this.sessions.map(
                    (session) => html`
                      <button
                        class=${session.session_id === this.sessionId ? "session-row active" : "session-row"}
                        ?disabled=${this.loading || this.sessionLoading || session.session_id === this.sessionId}
                        title=${session.session_id}
                        @click=${() => this.switchSession(session.session_id)}
                      >
                        <span class="session-row-title">${session.title ?? shortSessionId(session.session_id)}</span>
                        <span class="session-row-meta">
                          <span>${formatTime(session.updated_at)}</span>
                          <span>${session.message_count ?? 0} 条</span>
                        </span>
                      </button>
                    `,
                  )}
                </div>
              `}
        </div>
      </aside>
    `;
  }

  private renderLlmConfigHint() {
    const health = this.llmHealth;
    const llm = health?.llm ?? this.llmStatus;
    const voice = health?.voice;
    const llmMissing = llm.missing?.length ? llm.missing : ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"];
    const voiceMissing = voice?.missing?.length ? voice.missing : ["SILICONFLOW_API_KEY", "VOICE_BASE_URL", "VOICE_MODEL"];
    const llmIssue = health?.error ?? llm.health_error ?? (!llm.configured ? `缺少 ${llmMissing.join("、")}` : "");
    const voiceIssue = voice ? (voice.configured ? "硅基流动语音转写已配置" : `缺少 ${voiceMissing.join("、")}`) : "等待 /api/llm/health";
    const llmHealthLabel = health ? (health.ok ? "健康" : "异常") : "检查中";
    const llmState = health ? (health.ok ? "ok" : "warn") : llm.configured ? "ok" : "warn";
    const voiceState = voice?.configured ? "ok" : "warn";
    return html`
      <div class="llm-health-panel">
        <div class="health-grid" aria-label="LLM 与语音健康状态">
          <div class="health-cell" data-state=${llmState}>
            <span>LLM 健康</span>
            <strong>${llmHealthLabel}</strong>
            <small>${llm.provider ?? "openai_compatible"} · ${llm.model ?? "--"}</small>
          </div>
          <div class="health-cell" data-state=${voiceState}>
            <span>Voice 配置</span>
            <strong>${voice ? (voice.configured ? "已配置" : "未配置") : "检查中"}</strong>
            <small>${voice?.model ?? "--"}</small>
          </div>
          <div class="health-cell" data-state=${llm.configured ? "ok" : "warn"}>
            <span>模型</span>
            <strong>${llm.model ?? "--"}</strong>
            <small>voice ${voice?.reuse_llm ? "LLM 网关" : "SiliconFlow"} · ${llm.health_duration_ms ?? "--"}ms</small>
          </div>
        </div>
        ${llmIssue || (voice && !voice.configured) ? html`<div class="health-error">${llmIssue || "LLM 状态正常"} · ${voiceIssue}</div>` : nothing}
      </div>
    `;
  }

  private renderWorkbench() {
    return html`
      <main class="workbench">
        ${this.renderStatusStrip()}
        <div class="workbench-body">
          ${this.renderChatPanel()}
        </div>
      </main>
    `;
  }

  private renderStatusStrip() {
    const state = this.currentState;
    const lightMode = lightModeLabel(state.light_mode);
    const lightMeta = knownLight(state.light)
      ? [
          lightMode,
          typeof state.light_count === "number" && state.light_mode && state.light_mode !== "steady" && state.light_mode !== "sound" ? `${state.light_count} 次` : "",
          state.light_is_mock ? "sim/mock" : "",
          state.light_source_time ? formatTime(state.light_source_time) : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : "等待灯控执行结果";
    return html`
      <section class="status-strip" aria-label="硬件状态">
        <div class="metric">
          <div class="metric-label">温度</div>
          <div class="metric-value">${state.temperature ?? "--"}°C</div>
          <div class="metric-meta">${state.sensor_is_mock ? "sim/mock 数据" : "最近真实读数"}${state.temperature_source_time ? ` · ${formatTime(state.temperature_source_time)}` : ""}</div>
        </div>
        <div class="metric">
          <div class="metric-label">湿度</div>
          <div class="metric-value">${state.humidity ?? "--"}%</div>
          <div class="metric-meta">温湿度不会被灯控/蜂鸣指令清空</div>
        </div>
        <div class="metric">
          <div class="metric-label">三色灯</div>
          <div class="metric-value small">${lightLabel(state.light)}</div>
          <div class="metric-meta">${lightMeta}</div>
        </div>
        <div class="metric">
          <div class="metric-label">最近执行</div>
          <div class="metric-value small">${state.last_result ?? "idle"}</div>
          <div class="metric-meta">${formatTime(state.last_time)} · ${state.last_duration_ms ?? 0}ms</div>
        </div>
      </section>
    `;
  }

  private renderChatPanel() {
    return html`
      <section class=${this.hasUserMessages ? "chat-panel" : "chat-panel with-starter"}>
        <div class="panel-head">
          <div>
            <div class="panel-title">Agent Chat</div>
            <div class="panel-subtitle">FusionClaw Agent 决策 → 工控工具执行 → LLM 最终回答</div>
          </div>
          ${this.loading ? html`<span class="pill" data-state="warn">执行中</span>` : html`<span class="pill">Ctrl/Cmd + Enter</span>`}
        </div>
        ${this.hasUserMessages ? nothing : this.renderStarterPanel()}
        <div class="messages" aria-live="polite">
          ${repeat(
            this.messages,
            (message) => message.id,
            (message) => this.renderMessage(message),
          )}
        </div>
        ${this.lastError ? html`<div class="transport-note" role="status">连接状态：${friendlyTransportError(this.lastError)}</div>` : nothing}
        ${this.voiceError ? html`<div class="voice-note" role="status">语音识别：${this.voiceError}</div>` : nothing}
        <div class="composer">
          <textarea
            aria-label="Agent 指令"
            .value=${this.command}
            placeholder="例如：读取当前温湿度 / 绿色闪烁 5 次 / 温度超过 25°C 时红灯报警否则绿灯"
            @input=${(event: Event) => (this.command = (event.target as HTMLTextAreaElement).value)}
            @keydown=${this.onCommandKeyDown}
          ></textarea>
          <button
            class=${this.voiceRecording ? "voice-button recording" : "voice-button"}
            ?disabled=${this.loading || this.voiceBusy}
            @click=${() => void this.toggleVoiceRecording()}
          >
            ${this.voiceBusy ? "识别中" : this.voiceRecording ? "停止录音" : "语音指令"}
          </button>
          <button class="send" ?disabled=${this.loading || !this.command.trim()} @click=${() => this.sendCommand()}>
            ${this.loading ? "执行中" : "发送"}
          </button>
        </div>
      </section>
    `;
  }

  private renderStarterPanel() {
    return html`
      <div class="starter-panel">
        <div class="starter-head">
          <div>
            <div class="starter-title">快速开始</div>
            <div class="starter-subtitle">选择一条演示指令，发送第一条消息后这里会自动收起。</div>
          </div>
          <div class="control-group" style="margin:0;">
            <label for="hardware-mode">硬件模式</label>
            <select id="hardware-mode" .value=${this.hardwareMode} @change=${(event: Event) => (this.hardwareMode = (event.target as HTMLSelectElement).value)}>
              <option value="sim">sim 模拟</option>
              <option value="auto">auto 自动</option>
              <option value="remote">remote 真实 JHB100</option>
              <option value="local">local 串口</option>
            </select>
          </div>
        </div>
        <div class="starter-grid">
          ${this.quickSections.map(
            (section) => html`
              <div class="quick-section">
                <div class="quick-section-title">${section.title}</div>
                ${section.commands.map(
                  (item) => html`
                    <button class=${item.includes("关闭") ? "quick-button danger" : "quick-button"} @click=${() => this.useQuickCommand(item)}>
                      ${item}
                    </button>
                  `,
                )}
              </div>
            `,
          )}
        </div>
        ${this.renderLlmConfigHint()}
      </div>
    `;
  }

  private renderMessage(message: ChatMessage) {
    const displayText = message.role === "user" ? message.text : brandDisplayText(message.text);
    return html`
      <article class=${`message ${message.role}`}>
        <div class="message-head">
          <span>${message.role === "user" ? "User" : message.role === "system" ? "System" : "Agent"}</span>
          <span>${formatTime(message.createdAt)}${message.pending ? " · 决策中" : ""}</span>
        </div>
        ${message.response
          ? html`
              <div class="message-text full">${displayText}</div>
              ${message.error ? html`<div class="message-error-note">${friendlyTransportError(message.error)}</div>` : nothing}
              <details class="message-expand">
                <summary>
                  <span>执行证据</span>
                  <span>决策模式 · 工具 · 拓扑 · 时间线 · JSON</span>
                </summary>
                <div class="message-expanded-body">
                  ${this.renderMessageDetails(message.response)}
                </div>
              </details>
            `
          : html`<div class="message-text">${displayText}</div>`}
      </article>
    `;
  }

  private renderMessageDetails(response: ChatResponse) {
    return html`
      <div class="message-details">
        <div class="detail-grid">
          <div class="detail"><span>FusionClaw 决策模式</span><strong>${decisionModeLabel(response.planner)}</strong></div>
          <div class="detail"><span>intent</span><strong>${response.intent ?? "--"}</strong></div>
          <div class="detail"><span>duration</span><strong>${response.duration_ms ?? 0} ms</strong></div>
          <div class="detail"><span>llm</span><strong>${response.llm?.model ?? (response.llm?.configured ? "configured" : "missing")}</strong></div>
        </div>
        ${(response.tool_calls ?? []).map(
          (tool) => html`
            <div class="tool-call">
              <header>
                <span>${tool.name ?? "tool"}</span>
                <span>${tool.status ?? "unknown"}</span>
              </header>
              <div style="padding:10px;">${this.renderJsonViewer({ input: tool.input, plan: tool.plan, result: tool.result }, `${tool.name ?? "tool"} 调用详情`)}</div>
            </div>
          `,
        )}
        <div class="chat-evidence-grid">
          ${this.renderInlineTopology()}
          ${this.renderInlineTimeline(response.timeline ?? [])}
        </div>
      </div>
    `;
  }

  private renderInlineTopology() {
    return html`
      <div class="inline-panel">
        <div class="inline-panel-head">
          <span>硬件拓扑 / 工作流</span>
          <span>FusionClaw → Gateway → JHB100 → RS485</span>
        </div>
        <div class="inline-flow">
          <div class="inline-node"><strong>FusionClaw</strong><span>Control UI + Agent</span></div>
          <div class="inline-node"><strong>Gateway</strong><span>/api/chat + logs</span></div>
          <div class="inline-node"><strong>JHB100</strong><span>远端执行 / 串口桥接</span></div>
          <div class="inline-node"><strong>RS485</strong><span>9600 8N1 · Modbus</span></div>
          <div class="inline-node"><strong>外设</strong><span>温湿度 / 三色灯 / 报警</span></div>
        </div>
      </div>
    `;
  }

  private renderInlineTimeline(timeline: TimelineItem[]) {
    return html`
      <div class="inline-panel">
        <div class="inline-panel-head">
          <span>执行链路时间线</span>
          <span>instruction · analysis · compile · execution</span>
        </div>
        <div class="inline-timeline">
          ${timeline.length === 0
            ? html`<div class="empty" style="min-height:140px;">本轮回复暂无时间线。</div>`
            : timeline.map(
                (item) => html`
                  <div class="inline-timeline-row">
                    <span class=${item.status === "failed" ? "timeline-dot failed" : "timeline-dot"}></span>
                    <div>
                      <div class="inline-timeline-title">${stageLabel(item.stage)}</div>
                      <div class="inline-timeline-meta">${item.stage ?? "--"} · ${formatTime(item.time)}</div>
                    </div>
                    <div class="inline-timeline-delta">${item.delta_ms ?? 0}ms</div>
                  </div>
                `,
              )}
        </div>
      </div>
    `;
  }

  private renderRightPane() {
    return html`
      <aside class="pane right">
        <div class="pane-head">
          <div>
            <div class="pane-title">证据与历史</div>
            <div class="pane-subtitle">json · code · docs</div>
          </div>
        </div>
        <div class="right-stack">
          ${this.renderHistoryPanel()}
          ${this.renderEvidencePanel()}
        </div>
      </aside>
    `;
  }

  private renderHistoryPanel() {
    const history = this.currentHistory.slice(0, HISTORY_LIMIT);
    return html`
      <section>
        <div class="panel-head">
          <div>
            <div class="panel-title">温湿度 / 指令历史</div>
            <div class="panel-subtitle">${history.length} records</div>
          </div>
        </div>
        <div class="panel-body">
          ${this.renderHistoryStats(history)}
          ${this.renderTrend(history)}
          <div class="history-list">
            ${history.length === 0
              ? html`<div class="empty">等待日志记录</div>`
              : history.map(
                  (item) => html`
                    <div class="history-row">
                      <span>${formatTime(item.time)}</span>
                      <strong>${item.temperature ?? "--"}°C / ${item.humidity ?? "--"}% · ${item.instruction ?? actionLabel(item.action)}</strong>
                      <span>${item.duration_ms ?? 0}ms</span>
                    </div>
                  `,
                )}
          </div>
        </div>
      </section>
    `;
  }

  private renderHistoryStats(history: HistoryItem[]) {
    const recent = history.slice(0, 3);
    const knownStatuses = recent.map(historySuccessValue).filter((value): value is boolean => value !== null);
    const successCount = knownStatuses.filter(Boolean).length;
    const failedCount = knownStatuses.length - successCount;
    const durations = recent.map((item) => item.duration_ms).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    const averageDuration = durations.length > 0 ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length) : null;
    const stabilityLabel = recent.length === 0 ? "等待" : knownStatuses.length === 0 ? "未知" : failedCount === 0 ? "稳定" : "需关注";
    const stabilityState = failedCount > 0 ? "warn" : knownStatuses.length > 0 ? "ok" : "warn";
    const successRate = knownStatuses.length > 0 ? `${Math.round((successCount / knownStatuses.length) * 100)}%` : "--";
    return html`
      <div class="history-stats" aria-label="最近 3 次稳定性摘要">
        <div class="history-card" data-state=${stabilityState}>
          <span>最近 3 次稳定性</span>
          <strong>${stabilityLabel}</strong>
          <small>${recent.length} 条记录 · ${knownStatuses.length > 0 ? `成功 ${successCount}/${knownStatuses.length}` : "等待状态字段"}</small>
        </div>
        <div class="history-card" data-state=${knownStatuses.length === 0 || failedCount > 0 ? "warn" : "ok"}>
          <span>成功率</span>
          <strong>${successRate}</strong>
          <small>基于最近 ${knownStatuses.length || recent.length} 次可用状态</small>
        </div>
        <div class="history-card">
          <span>平均耗时</span>
          <strong>${averageDuration === null ? "--" : `${averageDuration}ms`}</strong>
          <small>${durations.length > 0 ? `最近 ${durations.length} 次执行` : "等待耗时数据"}</small>
        </div>
      </div>
    `;
  }

  private renderTrend(history: HistoryItem[]) {
    const points = history
      .slice()
      .reverse()
      .filter((item) => typeof item.temperature === "number")
      .map((item) => item.temperature as number);
    if (points.length < 2) {
      return html`<div class="trend empty">温度折线等待至少两条读取记录</div>`;
    }
    const min = Math.min(...points);
    const max = Math.max(...points);
    const range = max - min || 1;
    const coords = points
      .map((value, index) => {
        const x = 8 + (index / Math.max(1, points.length - 1)) * 284;
        const y = 70 - ((value - min) / range) * 56;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
    return html`
      <svg class="trend" viewBox="0 0 300 82" role="img" aria-label="温度历史折线">
        <polyline points=${coords} fill="none" stroke="#7bd7ef" stroke-width="2.4" />
        <text x="8" y="18" fill="#84909b" font-size="10">${min.toFixed(1)}°C - ${max.toFixed(1)}°C</text>
      </svg>
    `;
  }

  private renderEvidencePanel() {
    const tabs: Array<[typeof this.selectedEvidenceTab, string]> = [
      ["json", "最新 JSON"],
      ["tools", "工具"],
      ["resources", "资源"],
      ["code", "代码"],
      ["prompt", "Prompt"],
      ["skill", "Skill"],
    ];
    const activePanelId = `evidence-panel-${this.selectedEvidenceTab}`;
    return html`
      <section>
        <div class="panel-head">
          <div>
            <div class="panel-title">执行证据</div>
            <div class="panel-subtitle">traceable artifacts</div>
          </div>
          <a class="pill" href="/api/source/current_task" target="_blank" rel="noreferrer">current_task.ts</a>
        </div>
        <div class="evidence-tabs" role="tablist" aria-label="执行证据分类">
          ${tabs.map(
            ([key, label]) => html`
              <button
                id=${`evidence-tab-${key}`}
                class=${this.selectedEvidenceTab === key ? "tab-button active" : "tab-button"}
                role="tab"
                aria-selected=${this.selectedEvidenceTab === key ? "true" : "false"}
                aria-controls=${`evidence-panel-${key}`}
                @click=${() => (this.selectedEvidenceTab = key)}
              >
                ${label}
              </button>
            `,
          )}
        </div>
        <div class="evidence-body" id=${activePanelId} role="tabpanel" aria-labelledby=${`evidence-tab-${this.selectedEvidenceTab}`}>
          ${this.renderEvidenceContent()}
          <div style="height:12px"></div>
          ${this.currentDiagnostics.map(
            (item) => html`
              <div class="diagnostic">
                <strong>${item.title ?? item.code}</strong>
                <span>${item.hint ?? ""}</span>
              </div>
            `,
          )}
        </div>
      </section>
    `;
  }

  private renderEvidenceContent() {
    const evidence = this.currentEvidence;
    if (this.selectedEvidenceTab === "json") {
      return this.renderJsonViewer(this.lastResponse?.payload ?? this.currentState.raw_task_output ?? this.status, "最新响应 / 状态");
    }
    if (this.selectedEvidenceTab === "tools") {
      return this.renderJsonViewer(evidence.tools_catalog ?? {}, "tools.catalog.json");
    }
    if (this.selectedEvidenceTab === "resources") {
      return this.renderJsonViewer(evidence.attachment_index ?? {}, "attachment-index.json");
    }
    if (this.selectedEvidenceTab === "code") {
      return html`<pre class="code-block">${evidence.current_task_excerpt ?? "generated/current_task.ts 暂无内容"}</pre>`;
    }
    if (this.selectedEvidenceTab === "prompt") {
      return html`<pre class="code-block">${evidence.system_prompt_excerpt ?? "openclaw/system-prompt.md 暂无内容"}</pre>`;
    }
    return html`<pre class="code-block">${evidence.skill_excerpt ?? "skills/industrial-control-board/SKILL.md 暂无内容"}</pre>`;
  }

  private renderJsonViewer(value: unknown, title: string) {
    return html`
      <div class="json-viewer">
        <div class="json-toolbar">
          <strong>${title}</strong>
          <span>${jsonKind(value)} · ${jsonSummary(value)}</span>
        </div>
        <div class="json-tree" role="tree" aria-label=${title}>
          ${this.renderJsonNode(value, "root", 0)}
        </div>
      </div>
    `;
  }

  private renderJsonNode(value: unknown, label: string, depth: number) {
    const kind = jsonKind(value);
    if (Array.isArray(value)) {
      return this.renderJsonBranch(label, kind, value.length, value, depth);
    }
    if (value && typeof value === "object") {
      const entries = Object.entries(value as Record<string, unknown>);
      return this.renderJsonBranch(label, kind, entries.length, entries, depth);
    }
    const preview = jsonPreview(value);
    const displayPreview = kind === "string" ? brandDisplayText(preview) : preview;
    return html`
      <div class="json-node" role="treeitem">
        <div class="json-leaf">
          <span class="json-key">${label}</span>
          <span class="json-badge">${kind}</span>
          <span class=${`json-value json-kind-${kind}`} title=${displayPreview}>${displayPreview}</span>
        </div>
      </div>
    `;
  }

  private renderJsonBranch(label: string, kind: JsonKind, count: number, source: unknown[] | Array<[string, unknown]>, depth: number) {
    const items = Array.isArray(source) ? source.slice(0, 80) : [];
    const isTupleList = items.every((item) => Array.isArray(item) && item.length === 2);
    return html`
      <div class="json-node" role="treeitem" aria-expanded=${depth < 2 ? "true" : "false"}>
        <details ?open=${depth < 2}>
          <summary>
            <span class="json-branch-label">
              <span class="json-key">${label}</span>
              <span class="json-badge">${kind}</span>
            </span>
            <span class="json-preview">${count} ${kind === "array" ? "items" : "fields"}</span>
          </summary>
          <div class="json-children" role="group">
            ${items.length === 0
              ? html`<div class="json-leaf"><span class="json-value json-kind-empty">empty</span></div>`
              : items.map((item, index) => {
                  if (isTupleList) {
                    const [key, child] = item as [string, unknown];
                    return this.renderJsonNode(child, key, depth + 1);
                  }
                  return this.renderJsonNode(item, `[${index}]`, depth + 1);
                })}
            ${count > items.length ? html`<div class="json-truncated">还有 ${count - items.length} 项，已收起以保持面板流畅。</div>` : nothing}
          </div>
        </details>
      </div>
    `;
  }

  render() {
    return html`
      <div class="shell" style=${styleMap(this.layoutStyle)}>
        ${this.renderHeader()}
        <div class="console-body">
          ${this.renderLeftPane()}
          <div
            class=${this.draggingPane === "left" ? "drag-handle active" : "drag-handle"}
            title="拖动调整左侧栏，双击恢复默认布局"
            @pointerdown=${(event: PointerEvent) => this.startDrag("left", event)}
            @dblclick=${() => this.resetLayout()}
          ></div>
          ${this.renderWorkbench()}
          <div
            class=${this.draggingPane === "right" ? "drag-handle drag-right active" : "drag-handle drag-right"}
            title="拖动调整右侧证据区，双击恢复默认布局"
            @pointerdown=${(event: PointerEvent) => this.startDrag("right", event)}
            @dblclick=${() => this.resetLayout()}
          ></div>
          ${this.renderRightPane()}
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "industrial-board-app": IndustrialBoardApp;
  }
}

customElements.define("industrial-board-app", IndustrialBoardApp);
