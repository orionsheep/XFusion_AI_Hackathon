// @ts-nocheck
const fs = require("node:fs");
const path = require("node:path");
const { extractTextFromUpload } = require("./document-extract.ts");
const { generateAiDiagram, runDiagramAgent } = require("./ai-planner.ts");
const { DEFAULT_IMAGE_API, generateImage, toDataUrl } = require("./image-api.ts");

if (!globalThis.Bun) {
  console.error("This dev server runs on Bun. Use: bun server.ts");
  process.exit(1);
}

const root = __dirname;
const port = Number(process.env.PORT || 4173);
const HARDCODED_KIMI_API_KEY = "sk-D6MOquEvJhXGQpxAiTvZmyWXWAyURSRujDPUGmUDiHWMJyRu";
const HARDCODED_IMAGE_API_KEY = "sk-8nBvTli9sEkAYSVhrdBmOW81wZ5kbVPIOaNGgjNQL7foSN0O";

const mimeTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml; charset=utf-8"],
  [".png", "image/png"],
  [".txt", "text/plain; charset=utf-8"],
]);

function jsonResponse(payload, init = {}) {
  return new Response(JSON.stringify(payload), {
    ...init,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(init.headers || {}),
    },
  });
}

function resolveImageApiSettings() {
  const endpoint = process.env.JMRAI_IMAGE_ENDPOINT || process.env.IMAGE_API_ENDPOINT || DEFAULT_IMAGE_API.endpoint;
  if (process.env.JMRAI_API_KEY) {
    return { apiKey: process.env.JMRAI_API_KEY, keySource: "JMRAI_API_KEY", endpoint };
  }
  if (process.env.IMAGE_API_KEY) {
    return { apiKey: process.env.IMAGE_API_KEY, keySource: "IMAGE_API_KEY", endpoint };
  }
  return { apiKey: HARDCODED_IMAGE_API_KEY, keySource: "built-in jmrai image key", endpoint };
}

async function handleExtractText(request) {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, { status: 405 });
  }
  const formData = await request.formData();
  const file = formData.get("file");
  if (!file || typeof file.arrayBuffer !== "function") {
    return jsonResponse({ error: "请上传文件字段 file。" }, { status: 400 });
  }
  try {
    const bytes = await file.arrayBuffer();
    const result = await extractTextFromUpload({
      fileName: file.name || "upload",
      mimeType: file.type || "",
      bytes,
    });
    return jsonResponse(result);
  } catch (error) {
    return jsonResponse({ error: error.message || String(error) }, { status: 400 });
  }
}

async function handleGenerateDiagram(request) {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, { status: 405 });
  }
  let payload = {};
  try {
    payload = await request.json();
  } catch (_error) {
    return jsonResponse({ error: "Request body must be JSON" }, { status: 400 });
  }
  const text = String(payload.text || "").trim();
  if (!text) {
    return jsonResponse({ error: "text is required" }, { status: 400 });
  }
  const allowFallback = payload.allowFallback === true || payload.allowFallback === "true" || process.env.ALLOW_LOCAL_FALLBACK === "true";
  try {
    const result = await generateAiDiagram(text, {
      sourceName: payload.sourceName || "input",
      mode: payload.mode || "ai-first",
      planningMode: payload.planningMode || "",
      apiKey: process.env.KIMI_API_KEY || HARDCODED_KIMI_API_KEY,
      model: "kimi-k2.6",
      stream: false,
      disableThinking: true,
      maxTokens: Number(process.env.KIMI_MAX_TOKENS || 8192),
      primaryAttempts: 1,
      primaryTimeoutMs: Number(payload.primaryTimeoutMs || process.env.KIMI_PRIMARY_TIMEOUT_MS || 240000),
      fallbackModels: [],
      disableModelFailover: true,
      allowFallback,
    });
    return jsonResponse({
      source: result.source,
      fallbackReason: result.fallbackReason || "",
      repairAttempts: result.repairAttempts || 0,
      elapsedMs: result.elapsedMs || 0,
      svg: result.svg,
      spec: result.spec || null,
      model: result.model,
      ai: result.ai || result.artifacts?.ai || null,
      scoreHints: result.scoreHints || [],
      artifacts: result.artifacts || {},
    });
  } catch (error) {
    return jsonResponse(
      {
        source: "error",
        error: `模型调用失败：${error.message || String(error)}`,
        attempts: error.attempts || [],
        model: "kimi-k2.6",
        baseUrl: process.env.KIMI_BASE_URL || "http://218.28.9.108:50053/v1",
      },
      { status: 502 }
    );
  }
}

async function handleDiagramAgent(request) {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, { status: 405 });
  }
  let payload = {};
  try {
    payload = await request.json();
  } catch (_error) {
    return jsonResponse({ error: "Request body must be JSON" }, { status: 400 });
  }
  try {
    const result = await runDiagramAgent(
      {
        text: payload.text || "",
        question: payload.question || "",
        allowDiagramUpdate: false,
        currentSvg: payload.currentSvg || "",
        currentSpec: payload.currentSpec || null,
        history: payload.history || [],
        sourceName: payload.sourceName || "agent-input",
      },
      {
        apiKey: process.env.KIMI_API_KEY || HARDCODED_KIMI_API_KEY,
        maxTokens: Number(process.env.KIMI_MAX_TOKENS || 8192),
        timeoutMs: Number(process.env.KIMI_AGENT_TIMEOUT_MS || 120000),
      }
    );
    return jsonResponse(result);
  } catch (error) {
    return jsonResponse({ error: error.message || String(error) }, { status: 502 });
  }
}

async function handleGenerateImage(request) {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, { status: 405 });
  }
  let payload = {};
  try {
    payload = await request.json();
  } catch (_error) {
    return jsonResponse({ error: "Request body must be JSON" }, { status: 400 });
  }
  const text = String(payload.text || "").trim();
  if (!text) {
    return jsonResponse({ error: "text is required" }, { status: 400 });
  }
  const mockBase64 = process.env.JMRAI_MOCK_IMAGE_BASE64;
  if (mockBase64) {
    return jsonResponse({
      base64: mockBase64,
      dataUrl: toDataUrl(mockBase64),
      prompt: payload.prompt || "",
      request: { model: DEFAULT_IMAGE_API.model },
      source: "mock",
    });
  }
  try {
    const imageApi = resolveImageApiSettings();
    const image = await generateImage(
      {
        title: payload.title || payload.sourceName || "generated-diagram",
        type: payload.type || "generic",
        text,
        hints: Array.isArray(payload.hints) ? payload.hints : [],
      },
      {
        apiKey: imageApi.apiKey,
        endpoint: imageApi.endpoint,
        prompt: payload.prompt,
      }
    );
    return jsonResponse({
      base64: image.base64,
      dataUrl: image.dataUrl,
      prompt: image.prompt,
      request: image.request,
      source: "image-api",
      keySource: imageApi.keySource,
    });
  } catch (error) {
    const imageApi = resolveImageApiSettings();
    return jsonResponse({ error: error.message || String(error), endpoint: imageApi.endpoint, keySource: imageApi.keySource }, { status: 502 });
  }
}

function resolveRequestPath(requestUrl) {
  const url = new URL(requestUrl);
  const pathname = decodeURIComponent(url.pathname);
  const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const target = path.resolve(root, relativePath);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) return null;
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    return path.join(target, "index.html");
  }
  return target;
}

Bun.serve({
  port,
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/api/extract-text") {
      return handleExtractText(request);
    }
    if (url.pathname === "/api/generate-diagram") {
      return handleGenerateDiagram(request);
    }
    if (url.pathname === "/api/diagram-agent") {
      return handleDiagramAgent(request);
    }
    if (url.pathname === "/api/generate-image") {
      return handleGenerateImage(request);
    }
    const target = resolveRequestPath(request.url);
    if (!target || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
      return new Response("Not found", { status: 404 });
    }
    const contentType = mimeTypes.get(path.extname(target).toLowerCase()) || "application/octet-stream";
    return new Response(Bun.file(target), {
      headers: {
        "content-type": contentType,
        "cache-control": "no-store",
      },
    });
  },
});

console.log(`AutoDiagram Bun server: http://localhost:${port}`);
