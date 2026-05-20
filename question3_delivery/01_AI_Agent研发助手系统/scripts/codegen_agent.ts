import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { getLlmConfig, postChatWithRetry, type LlmCallResult } from "./llm_client";

interface CodegenArgs {
  instruction: string;
  hardware: string;
  out: string;
  log: string;
  maxRepairs: number;
  skipBuild: boolean;
  reuseExisting?: boolean;
}

export interface CodegenResult {
  ok: boolean;
  action: "codegen";
  out: string;
  instruction: string;
  hardware: string;
  intent: string;
  model?: string;
  repairs: number;
  generated_chars?: number;
  cached?: boolean;
  build?: {
    ok: boolean;
    status: number | null;
    stdout: string;
    stderr: string;
  };
  error?: string;
}

function eventPayload(value: CodegenResult): Record<string, unknown> {
  return { ...value };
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
const DEFAULT_OUT = path.join(ROOT, "generated", "current_task.ts");
const DEFAULT_LOG = path.join(ROOT, "logs", "dialogue.jsonl");
const BUILD_COMMAND =
  process.platform === "win32"
    ? { command: process.env.ComSpec ?? "cmd.exe", args: ["/d", "/s", "/c", "npm run build --silent"] }
    : { command: "npm", args: ["run", "build", "--silent"] };

function now(): string {
  return new Date().toISOString();
}

function appendEvent(logPath: string, instruction: string, stage: string, payload: Record<string, unknown>): void {
  mkdirSync(path.dirname(logPath), { recursive: true });
  appendFileSync(logPath, `${JSON.stringify({ time: now(), instruction, stage, payload })}\n`, "utf8");
}

function parseArgs(argv: string[]): CodegenArgs {
  const args: CodegenArgs = {
    instruction: "",
    hardware: "auto",
    out: DEFAULT_OUT,
    log: DEFAULT_LOG,
    maxRepairs: 2,
    skipBuild: false,
    reuseExisting: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = argv[index + 1];
    if (token === "--instruction") {
      args.instruction = next ?? "";
      index += 1;
    } else if (token === "--hardware") {
      args.hardware = next ?? args.hardware;
      index += 1;
    } else if (token === "--out") {
      args.out = path.resolve(next ?? args.out);
      index += 1;
    } else if (token === "--log") {
      args.log = path.resolve(next ?? args.log);
      index += 1;
    } else if (token === "--max-repairs") {
      args.maxRepairs = Math.max(0, Number(next ?? args.maxRepairs));
      index += 1;
    } else if (token === "--skip-build") {
      args.skipBuild = true;
    } else if (token === "--reuse-existing") {
      args.reuseExisting = true;
    }
  }
  if (!args.instruction.trim()) {
    throw new Error('usage: codegen_agent --instruction "读取当前温湿度" [--hardware remote]');
  }
  return args;
}

export function inferIntent(instruction: string): string {
  if (/超过|低于|大于|小于|阈值|联动|否则|如果/.test(instruction)) {
    return "link";
  }
  if (/警报|报警|声光|响|蜂鸣|蜂鸣器|sound|buzzer|alarm/i.test(instruction)) {
    return "alarm";
  }
  if (/红灯|绿灯|黄灯|三色灯|闪|关灯|关闭|熄灭|red|green|yellow|off/i.test(instruction)) {
    return "light";
  }
  return "read";
}

function stripCodeFence(text: string): string {
  const fenced = text.match(/```(?:ts|typescript)?\s*([\s\S]*?)\s*```/i);
  return (fenced?.[1] ?? text).trim();
}

function codegenSystemPrompt(): string {
  return [
    "你是 OpenClaw 工控板比赛系统的代码生成 Agent。只输出一个 TypeScript 文件，不要 Markdown，不要解释。",
    "你必须生成 generated/current_task.ts 的完整内容。",
    "硬件底层能力只能通过白名单导入：import { run } from \"../scripts/hardware_runtime\"; 也可以 export * from \"../scripts/hardware_runtime\"。",
    "禁止导入 fs、child_process、net、http、https、os、path、serialport，禁止 require，禁止 fetch，禁止直接读写文件或执行系统命令。",
    "生成文件必须包含注释字段：GENERATED_BY_OPENCLAW_LLM、ORIGINAL_INSTRUCTION、GENERATED_AT、LLM_MODEL、TASK_INTENT。",
    "CLI 行为必须兼容：必须原样调用 run(process.argv.slice(2))，打印一个 JSON 对象，并用 result.ok 决定 exitCode。",
    "绝对禁止硬编码 run([\"read\", ...])、run([\"light\", ...]) 或丢弃 CLI 参数；外层 Agent 会传入端口、硬件模式、地址、阈值等参数。",
    "禁止使用 require.main；主入口判断使用：if (typeof module !== \"undefined\" && !module.parent) { ... }。",
    "如果用户指令是读取温湿度、灯控、警报、温度阈值联动，都不要在生成代码里重写 Modbus；只委托 hardware_runtime.run。",
    "保留 export * from \"../scripts/hardware_runtime\"，以便测试能读取 CRC、帧构造和传感器解析函数。",
  ].join("\n");
}

function codegenUserPrompt(instruction: string, hardware: string, intent: string, model: string): string {
  return [
    `用户原始指令：${instruction}`,
    `硬件模式：${hardware}`,
    `任务意图：${intent}`,
    `LLM 模型：${model}`,
    "请生成完整 TypeScript 文件。文件应以注释元数据开头，且 ORIGINAL_INSTRUCTION 必须逐字包含用户原始指令。",
    "不要输出 ``` 包裹。",
  ].join("\n");
}

export function validateGeneratedCode(
  code: string,
  instruction: string,
  options: { requireInstruction?: boolean } = {},
): void {
  const requireInstruction = options.requireInstruction ?? true;
  const required = ["GENERATED_BY_OPENCLAW_LLM", "ORIGINAL_INSTRUCTION", "GENERATED_AT", "LLM_MODEL", "TASK_INTENT"];
  for (const marker of required) {
    if (!code.includes(marker)) {
      throw new Error(`generated code missing marker: ${marker}`);
    }
  }
  if (requireInstruction && !code.includes(instruction)) {
    throw new Error("generated code does not preserve the original instruction");
  }
  if (!/run\s*\(\s*process\.argv\.slice\s*\(\s*2\s*\)\s*\)/.test(code)) {
    throw new Error("generated code must delegate CLI args with run(process.argv.slice(2))");
  }

  const importMatches = [...code.matchAll(/\bimport\b[\s\S]*?\bfrom\s*["']([^"']+)["']/g)].map((match) => match[1]);
  const exportMatches = [...code.matchAll(/\bexport\s+\*\s+from\s*["']([^"']+)["']/g)].map((match) => match[1]);
  const modules = [...importMatches, ...exportMatches];
  if (modules.length === 0) {
    throw new Error("generated code must import the hardware runtime whitelist");
  }
  for (const moduleName of modules) {
    if (moduleName !== "../scripts/hardware_runtime") {
      throw new Error(`disallowed import in generated code: ${moduleName}`);
    }
  }

  const forbidden = [
    /\brequire\s*\(/,
    /\bfrom\s*["']node:/,
    /\bfrom\s*["']fs["']/,
    /\bfrom\s*["']child_process["']/,
    /\bfrom\s*["']net["']/,
    /\bfrom\s*["']http["']/,
    /\bfrom\s*["']https["']/,
    /\bfetch\s*\(/,
    /\brun\s*\(\s*\[/,
    /\bspawnSync\b/,
    /\bexecSync\b/,
    /\bwriteFile/,
    /\bappendFile/,
  ];
  for (const pattern of forbidden) {
    if (pattern.test(code)) {
      throw new Error(`generated code violates whitelist: ${pattern}`);
    }
  }
}

function normalizeCommentValue(value: string): string {
  return value.replace(/\r?\n/g, " ").replace(/\*\//g, "* /").trim();
}

function replaceCommentField(code: string, field: string, value: string): string {
  const line = `// ${field}: ${normalizeCommentValue(value)}`;
  const pattern = new RegExp(`^//\\s*${field}:.*$`, "m");
  return pattern.test(code) ? code.replace(pattern, line) : `${line}\n${code}`;
}

function normalizeGeneratedMetadata(code: string, params: { instruction: string; model: string; intent: string }): string {
  let next = code.includes("GENERATED_BY_OPENCLAW_LLM") ? code : `// GENERATED_BY_OPENCLAW_LLM\n${code}`;
  next = replaceCommentField(next, "ORIGINAL_INSTRUCTION", params.instruction);
  next = replaceCommentField(next, "GENERATED_AT", new Date().toISOString());
  next = replaceCommentField(next, "LLM_MODEL", params.model);
  next = replaceCommentField(next, "TASK_INTENT", params.intent);
  return next;
}

function tryReuseExistingGeneratedTask(args: CodegenArgs, instruction: string): CodegenResult | null {
  if (!args.reuseExisting || !existsSync(args.out)) {
    return null;
  }
  try {
    const existing = readFileSync(args.out, "utf8");
    validateGeneratedCode(existing, instruction, { requireInstruction: false });
    const result: CodegenResult = {
      ok: true,
      action: "codegen",
      out: args.out,
      instruction,
      hardware: args.hardware,
      intent: inferIntent(instruction),
      repairs: 0,
      generated_chars: existing.length,
      cached: true,
    };
    appendEvent(args.log, instruction, "codegen_cache_hit", eventPayload(result));
    appendEvent(args.log, instruction, "codegen_ok", eventPayload(result));
    return result;
  } catch (error) {
    appendEvent(args.log, instruction, "codegen_cache_miss", {
      out: args.out,
      reason: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

async function requestCode(params: {
  instruction: string;
  hardware: string;
  intent: string;
  repairContext?: string;
}): Promise<LlmCallResult<string>> {
  const config = getLlmConfig();
  const timeoutMs = Math.max(config.timeoutMs, 60000);
  const baseMessages = [
    { role: "system" as const, content: codegenSystemPrompt() },
    {
      role: "user" as const,
      content: params.repairContext
        ? [
            codegenUserPrompt(params.instruction, params.hardware, params.intent, config.model),
            "",
            "上一次生成失败，请修复完整文件。",
            params.repairContext,
          ].join("\n")
        : codegenUserPrompt(params.instruction, params.hardware, params.intent, config.model),
    },
  ];
  return postChatWithRetry(
    { ...config, timeoutMs },
    [
      {
        messages: baseMessages,
        temperature: 0,
        maxTokens: 1600,
        timeoutMs,
        allowReasoning: true,
        stream: false,
      },
    ],
  );
}

function buildProject(): NonNullable<CodegenResult["build"]> {
  const completed = spawnSync(BUILD_COMMAND.command, BUILD_COMMAND.args, {
    cwd: ROOT,
    encoding: "utf8",
  });
  return {
    ok: completed.status === 0,
    status: completed.status,
    stdout: (completed.stdout ?? "").trim(),
    stderr: (completed.stderr ?? completed.error?.message ?? "").trim(),
  };
}

export async function generateTaskCode(args: CodegenArgs): Promise<CodegenResult> {
  const instruction = args.instruction.trim();
  const intent = inferIntent(instruction);
  const config = getLlmConfig();
  appendEvent(args.log, instruction, "codegen_start", {
    out: args.out,
    hardware: args.hardware,
    intent,
    model: config.model,
    llm_configured: config.configured,
    reuse_existing: args.reuseExisting,
  });
  const cached = tryReuseExistingGeneratedTask(args, instruction);
  if (cached) {
    return cached;
  }
  if (!config.configured) {
    const result: CodegenResult = {
      ok: false,
      action: "codegen",
      out: args.out,
      instruction,
      hardware: args.hardware,
      intent,
      model: config.model,
      repairs: 0,
      error: `LLM 未配置：缺少 ${config.missing.join(", ")}`,
    };
    appendEvent(args.log, instruction, "codegen_failed", eventPayload(result));
    return result;
  }

  let repairContext = "";
  let lastError = "";
  for (let attempt = 0; attempt <= args.maxRepairs; attempt += 1) {
    const response = await requestCode({
      instruction,
      hardware: args.hardware,
      intent,
      repairContext: repairContext || undefined,
    });
    if (!response.ok || !response.value) {
      lastError = response.error ?? "LLM codegen failed";
      repairContext = `LLM 调用失败：${lastError}`;
      appendEvent(args.log, instruction, "codegen_repair", {
        attempt,
        reason: lastError,
      });
      continue;
    }

    let code = normalizeGeneratedMetadata(stripCodeFence(response.value), {
      instruction,
      model: response.model ?? config.model,
      intent,
    });
    try {
      validateGeneratedCode(code, instruction);
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      repairContext = `静态校验失败：${lastError}\n上一次代码：\n${code.slice(0, 7000)}`;
      appendEvent(args.log, instruction, "codegen_repair", {
        attempt,
        reason: lastError,
      });
      continue;
    }

    mkdirSync(path.dirname(args.out), { recursive: true });
    writeFileSync(args.out, code.endsWith("\n") ? code : `${code}\n`, "utf8");
    if (args.skipBuild) {
      const result: CodegenResult = {
        ok: true,
        action: "codegen",
        out: args.out,
        instruction,
        hardware: args.hardware,
        intent,
        model: response.model ?? config.model,
        repairs: attempt,
        generated_chars: code.length,
      };
      appendEvent(args.log, instruction, "codegen_ok", eventPayload(result));
      return result;
    }

    const buildResult = buildProject();
    if (buildResult.ok) {
      const result: CodegenResult = {
        ok: true,
        action: "codegen",
        out: args.out,
        instruction,
        hardware: args.hardware,
        intent,
        model: response.model ?? config.model,
        repairs: attempt,
        generated_chars: code.length,
        build: buildResult,
      };
      appendEvent(args.log, instruction, "codegen_ok", eventPayload(result));
      return result;
    }

    lastError = buildResult.stderr || buildResult.stdout || "TypeScript build failed";
    repairContext = `TypeScript 编译失败：\n${lastError}\n上一次代码：\n${readFileSync(args.out, "utf8").slice(0, 7000)}`;
    appendEvent(args.log, instruction, "codegen_repair", {
      attempt,
      reason: "typescript_build_failed",
      build: buildResult,
    });
  }

  const result: CodegenResult = {
    ok: false,
    action: "codegen",
    out: args.out,
    instruction,
    hardware: args.hardware,
    intent,
    model: config.model,
    repairs: args.maxRepairs,
    error: lastError || "codegen failed",
  };
  appendEvent(args.log, instruction, "codegen_failed", eventPayload(result));
  return result;
}

async function main(): Promise<number> {
  try {
    const args = parseArgs(process.argv.slice(2));
    const result = await generateTaskCode(args);
    console.log(JSON.stringify(result));
    return result.ok ? 0 : 1;
  } catch (error) {
    console.log(JSON.stringify({ ok: false, action: "codegen", error: error instanceof Error ? error.message : String(error) }));
    return 1;
  }
}

if (require.main === module) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.log(JSON.stringify({ ok: false, action: "codegen", error: String(error) }));
      process.exitCode = 1;
    });
}
