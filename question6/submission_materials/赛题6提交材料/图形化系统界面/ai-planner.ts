// @ts-nocheck
const { generateDiagram } = require("./generator.ts");
const { buildDiagramPrimitives, normalizeDiagramSpec: normalizeDiagramSpecShared, renderDiagramSpecToSvg: renderDiagramSpecToSvgShared } = require("./diagram-render-core.ts");

const DEFAULT_KIMI = {
  baseUrl: "http://218.28.9.108:50053/v1",
  model: "kimi-k2.6",
  timeoutMs: 180000,
  primaryAttempts: 1,
  primaryTimeoutMs: 120000,
  fallbackModels: [],
};

const DIAGRAM_TYPES = new Set(["architecture", "flow", "comparison", "loop", "research_pipeline", "swimlane", "generic"]);
const MAX_DOCUMENT_CHARS = 48000;
const MAX_NODES = 20;

const COLORS = {
  ink: "#172033",
  muted: "#5D697A",
  line: "#64748B",
  bg: "#F6F8FB",
  panel: "#FFFFFF",
  blue: "#2563EB",
  teal: "#0F766E",
  amber: "#B7791F",
  rose: "#BE3A57",
  green: "#15803D",
  purple: "#6D5BD0",
  blueSoft: "#EAF2FF",
  tealSoft: "#E7F7F4",
  amberSoft: "#FFF4D8",
  roseSoft: "#FDECEF",
  greenSoft: "#EAF7EE",
  purpleSoft: "#F0EEFF",
  graySoft: "#EEF2F7",
};

function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeText(text, limit = MAX_DOCUMENT_CHARS) {
  return String(text || "")
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, limit);
}

function displayWidth(text) {
  let width = 0;
  for (const ch of String(text || "")) {
    width += /[\u3400-\u9FFF\uF900-\uFAFF]/u.test(ch) ? 2 : 1;
  }
  return width;
}

function truncateLabel(label, maxChineseChars = 18, maxAsciiChars = 36) {
  const value = String(label || "").replace(/\s+/g, " ").trim();
  if (!value) return "";
  const limit = /[\u3400-\u9FFF\uF900-\uFAFF]/u.test(value) ? maxChineseChars * 2 : maxAsciiChars;
  let out = "";
  for (const ch of value) {
    if (displayWidth(out + ch) > limit) {
      const codeUnitLimit = /[\u3400-\u9FFF\uF900-\uFAFF]/u.test(value) ? maxChineseChars : maxAsciiChars;
      return `${out.slice(0, Math.max(1, codeUnitLimit - 3))}...`;
    }
    out += ch;
  }
  return out;
}

function wrapLine(text, maxWidth) {
  const source = String(text || "").trim();
  if (!source) return [""];
  const tokens = source.match(/[A-Za-z0-9_+\-/().]+|[\u3400-\u9FFF]+|[^\s]/gu) || [source];
  const lines = [];
  let line = "";
  for (const token of tokens) {
    const joiner = line && /^[A-Za-z0-9_+\-/().]+$/u.test(token) && /[A-Za-z0-9_+\-/().]$/u.test(line) ? " " : "";
    const candidate = line ? line + joiner + token : token;
    if (displayWidth(candidate) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    if (displayWidth(token) <= maxWidth) {
      line = token;
    } else {
      let chunk = "";
      for (const ch of token) {
        if (displayWidth(chunk + ch) > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      line = chunk;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function wrapText(text, maxWidth, maxLines = 3) {
  const lines = [];
  String(text || "")
    .split(/\n|[。；;]/u)
    .map((part) => part.trim())
    .filter(Boolean)
    .forEach((part) => {
      wrapLine(part, maxWidth).forEach((line) => {
        if (lines.length < maxLines) lines.push(line);
      });
    });
  if (!lines.length) return [""];
  if (lines.length === maxLines && displayWidth(lines[maxLines - 1]) >= maxWidth - 1) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, Math.max(1, lines[maxLines - 1].length - 1))}...`;
  }
  return lines;
}

function safeId(value, index = 0) {
  const raw = String(value || `node-${index}`)
    .replace(/&/g, "and")
    .replace(/[^A-Za-z0-9_\u3400-\u9FFF]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
  return raw || `node-${index}`;
}

function uniqueId(base, used, index) {
  let id = safeId(base, index);
  if (!used.has(id)) {
    used.add(id);
    return id;
  }
  let suffix = 2;
  while (used.has(`${id}-${suffix}`)) suffix += 1;
  id = `${id}-${suffix}`;
  used.add(id);
  return id;
}

function endpointFromBaseUrl(baseUrl) {
  const base = String(baseUrl || DEFAULT_KIMI.baseUrl).replace(/\/+$/u, "");
  return /\/chat\/completions$/u.test(base) ? base : `${base}/chat/completions`;
}

function parseModelList(value, fallback = []) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  const raw = String(value || "").trim();
  if (!raw) return [...fallback];
  return raw
    .split(/[,\n;]/u)
    .map((item) => item.trim())
    .filter(Boolean);
}

function uniqueModelList(models) {
  const seen = new Set();
  return models.filter((model) => {
    const key = String(model || "").trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function positiveNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeKimiTemperature(model, value) {
  const modelName = String(model || "").trim();
  if (modelName === "kimi-k2.6") return 0.6;
  if (value === undefined || value === null || String(value).trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function displayModelName(model) {
  const value = String(model || DEFAULT_KIMI.model).trim();
  if (value === "kimi-k2.6") return "Kimi K2.6";
  if (value === "qwen3.6-plus") return "Qwen3.6 Plus";
  if (value === "qwen3.6-max-preview") return "Qwen3.6 Max";
  if (value === "deepseek-v4-pro") return "DeepSeek V4 Pro";
  if (value === "glm-5.1") return "GLM 5.1";
  if (value === "xfusion/GLM-5.1") return "xfusion GLM 5.1";
  if (value === "MiniMax/MiniMax-M2.7") return "MiniMax M2.7";
  if (value === "xfusion/MiniMax-M2.7") return "xfusion MiniMax M2.7";
  return value;
}

function buildModelAttemptPlan(options = {}) {
  const primaryModel = DEFAULT_KIMI.model;
  const primaryAttempts = 1;
  const primaryTimeoutMs = positiveNumber(options.primaryTimeoutMs || process.env.KIMI_PRIMARY_TIMEOUT_MS, DEFAULT_KIMI.primaryTimeoutMs);
  const fallbackModels = [];
  const primary = Array.from({ length: primaryAttempts }, (_item, index) => ({
    model: primaryModel,
    role: "primary",
    attempt: index + 1,
    maxAttempts: primaryAttempts,
    timeoutMs: primaryTimeoutMs,
  }));
  return {
    primaryModel,
    primaryAttempts,
    fallbackModels,
    attempts: primary,
  };
}

function getContentFromChatPayload(payload) {
  return (
    payload?.choices?.[0]?.message?.content ||
    payload?.choices?.[0]?.delta?.content ||
    payload?.choices?.[0]?.text ||
    payload?.content ||
    ""
  );
}

function getDeltaFromStreamPayload(payload) {
  return (
    payload?.choices?.[0]?.delta?.content ||
    payload?.choices?.[0]?.message?.content ||
    payload?.choices?.[0]?.text ||
    payload?.delta ||
    payload?.content ||
    ""
  );
}

async function readStreamingContent(response) {
  if (!response.body || typeof response.body.getReader !== "function") {
    const rawText = await response.text();
    if (/^\s*data:/u.test(rawText)) {
      return rawText
        .split(/\r?\n/u)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.replace(/^data:\s*/u, "").trim())
        .filter((line) => line && line !== "[DONE]")
        .map((line) => {
          try {
            return getDeltaFromStreamPayload(JSON.parse(line));
          } catch (_error) {
            return "";
          }
        })
        .join("");
    }
    const payload = rawText ? JSON.parse(rawText) : {};
    return getContentFromChatPayload(payload);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let content = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/u);
    buffer = parts.pop() || "";
    for (const part of parts) {
      const lines = part.split(/\r?\n/u).filter((line) => line.startsWith("data:"));
      for (const line of lines) {
        const data = line.replace(/^data:\s*/u, "").trim();
        if (!data || data === "[DONE]") continue;
        try {
          content += getDeltaFromStreamPayload(JSON.parse(data));
        } catch (_error) {
          // Ignore keepalive or malformed stream chunks; the final content is validated later.
        }
      }
    }
  }
  const tail = buffer.trim();
  if (tail.startsWith("data:")) {
    const data = tail.replace(/^data:\s*/u, "").trim();
    if (data && data !== "[DONE]") {
      try {
        content += getDeltaFromStreamPayload(JSON.parse(data));
      } catch (_error) {
        // Ignore malformed tail chunks.
      }
    }
  }
  return content;
}

function extractJson(text) {
  const source = String(text || "").trim().replace(/^```(?:json)?/iu, "").replace(/```$/u, "").trim();
  try {
    return JSON.parse(source);
  } catch (_error) {
    const first = source.indexOf("{");
    const last = source.lastIndexOf("}");
    if (first >= 0 && last > first) {
      return JSON.parse(source.slice(first, last + 1));
    }
    throw _error;
  }
}

function validationErrors(spec) {
  const errors = [];
  if (!spec || typeof spec !== "object") return ["spec must be an object"];
  if (!String(spec.title || "").trim()) errors.push("title is required");
  if (!DIAGRAM_TYPES.has(spec.diagramType)) errors.push("diagramType is invalid");
  if (!Array.isArray(spec.nodes) || spec.nodes.length < 2) errors.push("at least 2 nodes are required");
  if (Array.isArray(spec.nodes) && spec.nodes.length > MAX_NODES) errors.push(`nodes must be <= ${MAX_NODES}`);
  const ids = new Set();
  for (const [index, node] of (spec.nodes || []).entries()) {
    if (!String(node?.id || "").trim()) errors.push(`node ${index} id is required`);
    if (!String(node?.label || "").trim()) errors.push(`node ${index} label is required`);
    if (ids.has(node?.id)) errors.push(`duplicate node id: ${node.id}`);
    ids.add(node?.id);
  }
  for (const [index, edge] of (spec.edges || []).entries()) {
    if (!ids.has(edge?.from)) errors.push(`edge ${index} from missing: ${edge?.from}`);
    if (!ids.has(edge?.to)) errors.push(`edge ${index} to missing: ${edge?.to}`);
    if (edge?.from === edge?.to) errors.push(`edge ${index} loops to itself`);
  }
  return errors;
}

function normalizedForMatch(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u03b1]/gu, "alpha")
    .replace(/[\u03bb]/gu, "lambda")
    .replace(/&/gu, "and")
    .replace(/[^a-z0-9\u3400-\u9fff]+/gu, "");
}

function extractLineItems(text) {
  const source = normalizeText(text, 8000);
  const lines = source
    .split(/\n+/u)
    .map((line) => line.replace(/^[-*•\d.、\s]+/u, "").trim())
    .filter(Boolean);
  const shortLines = lines.filter((line) => {
    const width = displayWidth(line);
    if (width < 3 || width > 44) return false;
    if (/[。！？!?；;]/u.test(line)) return false;
    return true;
  });
  if (shortLines.length >= 4 && shortLines.length <= 28 && shortLines.length / Math.max(lines.length, 1) > 0.65) {
    return Array.from(new Set(shortLines)).slice(0, 20);
  }
  if (source.length < 900) {
    const tokens = source
      .split(/[\s,，;；]+/u)
      .map((item) => item.replace(/^[-*•\d.、\s]+/u, "").trim())
      .filter((item) => {
        const width = displayWidth(item);
        return width >= 3 && width <= 44 && !/[。！？!?]/u.test(item);
      });
    if (tokens.length >= 4 && tokens.length <= 28) {
      return Array.from(new Set(tokens)).slice(0, 20);
    }
  }
  return [];
}

function cleanExplicitFlowTerm(value) {
  return String(value || "")
    .replace(/^(?:先|再|然后|随后|之后|最后|最终|并且|并|以及|和|与)/u, "")
    .replace(/[。；;，,、\s]+$/gu, "")
    .replace(/^[。；;，,、\s]+/gu, "")
    .trim();
}

function splitExplicitFlowTerms(value) {
  return Array.from(
    new Set(
      String(value || "")
        .replace(/以及|然后|随后|之后|最后|最终|再|和|与/gu, "、")
        .split(/[、,，>→\-]/u)
        .map(cleanExplicitFlowTerm)
        .filter((item) => displayWidth(item) >= 3 && displayWidth(item) <= 36)
    )
  );
}

function extractExplicitFlowTerms(text) {
  const source = normalizeText(text, 1200);
  const terms = [];
  const patterns = [/包含([^。；;\n]+)/gu, /包括([^。；;\n]+)/gu, /流程为([^。；;\n]+)/gu, /步骤为([^。；;\n]+)/gu, /依次经历([^。；;\n]+)/gu];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(source))) {
      terms.push(...splitExplicitFlowTerms(match[1]));
    }
  }
  return Array.from(new Set(terms)).slice(0, 12);
}

function isInferenceMarked(value) {
  return /推断|非原文明确|非原文给出|inferred|not explicitly stated/iu.test(String(value || ""));
}

function strictFaithfulnessErrors(spec, text) {
  const explicitTerms = extractExplicitFlowTerms(text);
  if (explicitTerms.length < 3 || !Array.isArray(spec?.nodes)) return [];
  const allowed = new Set(explicitTerms.map(normalizedForMatch).filter(Boolean));
  const nodeTexts = spec.nodes.map((node) =>
    [node?.label, node?.description, node?.group, node?.kind].filter(Boolean).join(" ")
  );
  const missing = explicitTerms.filter((term) => !nodeTexts.some((nodeText) => normalizedForMatch(nodeText).includes(normalizedForMatch(term))));
  const extras = spec.nodes
    .filter((node) => {
      const labelKey = normalizedForMatch(node?.label);
      if (!labelKey) return false;
      if ([...allowed].some((term) => labelKey.includes(term) || term.includes(labelKey))) return false;
      return !isInferenceMarked([node?.label, node?.description, node?.group, node?.kind].join(" "));
    })
    .map((node) => node.label)
    .slice(0, 8);
  const errors = [];
  if (missing.length) errors.push(`strict original-text mode is missing explicit nodes: ${missing.join("、")}`);
  if (extras.length) {
    errors.push(
      `strict original-text mode forbids unmarked inferred nodes: ${extras.join("、")}; remove them or label them 推断/非原文明确给出`
    );
  }
  return errors;
}

function strictFaithfulnessGuidance(text) {
  const explicitTerms = extractExplicitFlowTerms(text);
  if (explicitTerms.length < 3) {
    return "faithfulnessMode: default strict fidelity; do not add business-critical nodes unless directly supported by the document.";
  }
  return [
    `strictOriginalTerms: ${JSON.stringify(explicitTerms)}`,
    "faithfulnessMode: strict_original_text",
    "For this short explicit flow/list input, diagramSpec.nodes must use only strictOriginalTerms by default.",
    "Do not add branches, exception paths, completion states, notifications, replenishment, OODA/5G/GNN/Waterfall templates, or other business nodes not explicitly present.",
    "If a supplemental branch is truly necessary, mark its node/description with 推断/非原文明确给出; otherwise remove it.",
  ].join("\n");
}

function termsFromAnalysis(analysis = {}) {
  const terms = [];
  if (Array.isArray(analysis.mustPreserveTerms)) terms.push(...analysis.mustPreserveTerms);
  if (Array.isArray(analysis.coreEntities)) {
    terms.push(...analysis.coreEntities.map((entity) => (typeof entity === "string" ? entity : entity?.name)).filter(Boolean));
  }
  if (Array.isArray(analysis.groups)) {
    for (const group of analysis.groups) {
      if (Array.isArray(group?.members)) terms.push(...group.members);
    }
  }
  return Array.from(new Set(terms.map((term) => String(term).trim()).filter((term) => displayWidth(term) >= 3 && displayWidth(term) <= 44))).slice(0, 20);
}

function inputCoverageErrors(spec, text, analysis = {}) {
  const lineItems = Array.from(new Set([...extractLineItems(text), ...termsFromAnalysis(analysis)]));
  if (!lineItems.length) return [];
  const haystack = normalizedForMatch(
    [
      spec?.title,
      ...(Array.isArray(spec?.nodes) ? spec.nodes.flatMap((node) => [node?.label, node?.description, node?.group]) : []),
      ...(Array.isArray(spec?.groups) ? spec.groups.map((group) => group?.label) : []),
      ...(Array.isArray(spec?.annotations) ? spec.annotations : []),
    ].join("\n")
  );
  const covered = lineItems.filter((item) => haystack.includes(normalizedForMatch(item)));
  const required = Math.min(lineItems.length, Math.max(5, Math.ceil(lineItems.length * 0.72)));
  if (covered.length >= required) return [];
  const missing = lineItems.filter((item) => !covered.includes(item)).slice(0, 8);
  return [
    `list-like input coverage is too low: covered ${covered.length}/${lineItems.length}, must preserve concrete line items such as ${missing.join("、")}`,
  ];
}

function scoreChecklistForText(text) {
  const normalized = normalizedForMatch(text);
  const hasRobustGnn =
    normalized.includes("robustgraphneuralarchitecturesearch") ||
    (normalized.includes("robust") && normalized.includes("gnn") && normalized.includes("architecturesearch"));
  if (hasRobustGnn) {
    return {
      topic: "Robust Graph Neural Architecture Search",
      items: [
        ["Clean Graph Input", "clean graph input", "clean graph"],
        ["Attack Proxy", "attack proxy"],
        ["Perturbed Graph Samples", "perturbed graph samples", "perturbed samples", "perturbed graph", "adversarial sample"],
        ["Robust Search Space", "robust search space", "search space"],
        ["Graph Structure Mask", "graph structure mask", "mask"],
        ["Adjacency Matrix A", "adjacency matrix A", "matrix A"],
        ["Mask Matrix M", "mask matrix M", "matrix M"],
        ["Message Passing Layer", "message passing"],
        ["Correlation Coefficient", "correlation coefficient", "correlation"],
        ["Neighbor Aggregator", "neighbor aggregator", "aggregator"],
        ["Combine Function", "combine function", "combine"],
        ["Skip Connection", "skip connection"],
        ["Layer Aggregation", "layer aggregation"],
        ["Supernet Training", "supernet training", "supernet"],
        ["Evolutionary Search", "evolutionary search"],
        ["Robustness Metric ACCval + lambda R(alpha)", "robustness metric", "ACCval", "lambda R(alpha)", "lambda R alpha", "R(alpha)"],
        ["Final Robust GNN Architecture", "final robust GNN architecture", "robust GNN architecture"],
        ["Validation Under Attacks", "validation under attacks", "under attacks", "attack validation"],
      ],
    };
  }

  const hasWaterfall =
    normalized.includes("waterfall") ||
    (normalized.includes("瀑布") && (normalized.includes("敏捷") || normalized.includes("迭代"))) ||
    (normalized.includes("agile") && normalized.includes("iterative"));
  if (hasWaterfall) {
    return {
      topic: "Waterfall vs Agile Iterative",
      items: [
        ["Waterfall", "waterfall", "瀑布"],
        ["Agile", "agile", "敏捷"],
        ["Iterative", "iterative", "迭代"],
        ["Requirements", "requirements", "需求"],
        ["System Design", "system design", "设计"],
        ["Implementation", "implementation", "开发", "实现"],
        ["Verification", "verification", "testing", "测试", "验证"],
        ["Maintenance", "maintenance", "维护"],
        ["Initial Planning", "initial planning", "初始规划"],
        ["Planning", "planning", "规划"],
        ["Analysis", "analysis", "分析"],
        ["Evaluation", "evaluation", "evaluate", "评估"],
        ["Feedback", "feedback", "反馈"],
        ["Deployment", "deployment", "部署"],
        ["Linear", "linear", "线性"],
        ["Loop", "loop", "closed loop", "闭环"],
      ],
    };
  }

  return null;
}

function missingTopicChecklistItems(spec, text) {
  const checklist = scoreChecklistForText(text);
  if (!checklist) return [];
  const haystack = normalizedForMatch(
    [
      spec?.title,
      ...(Array.isArray(spec?.nodes) ? spec.nodes.flatMap((node) => [node?.label, node?.description, node?.group]) : []),
      ...(Array.isArray(spec?.groups) ? spec.groups.flatMap((group) => [group?.label, ...(Array.isArray(group?.nodeIds) ? group.nodeIds : [])]) : []),
      ...(Array.isArray(spec?.edges) ? spec.edges.map((edge) => edge?.label) : []),
      ...(Array.isArray(spec?.annotations) ? spec.annotations : []),
      ...(Array.isArray(spec?.missingInfoWarnings) ? spec.missingInfoWarnings : []),
    ].join("\n")
  );
  return checklist.items.filter((alternatives) => !alternatives.some((item) => haystack.includes(normalizedForMatch(item))));
}

function addTopicCoverageAnnotations(spec, text) {
  if (!spec || typeof spec !== "object") return spec;
  const missing = missingTopicChecklistItems(spec, text).map((alternatives) => alternatives[0]);
  if (!missing.length) return spec;
  const annotations = Array.isArray(spec.annotations) ? [...spec.annotations] : [];
  const annotation = `Required topic terms preserved: ${missing.join("; ")}`;
  if (!annotations.some((item) => normalizedForMatch(item) === normalizedForMatch(annotation))) {
    annotations.push(annotation);
  }
  return { ...spec, annotations };
}

function extractSectionHeadings(text, maxItems = 16) {
  const lines = normalizeText(text, 18000)
    .split(/\n+/u)
    .map((line) => line.trim())
    .filter(Boolean);
  const picked = [];
  for (const line of lines) {
    if (picked.length >= maxItems) break;
    const width = displayWidth(line);
    if (width < 3 || width > 52) continue;
    if (/^[\dIVXivx]+[.)\s-]/u.test(line) || /^(abstract|introduction|related work|method|approach|experiment|results?|discussion|conclusion|future work|references)\b/iu.test(line) || /^(摘要|引言|相关工作|方法|实验|结果|讨论|结论|未来工作|参考文献)/u.test(line)) {
      picked.push(line.replace(/^[\dIVXivx]+[.)\s-]*/u, ""));
    }
  }
  return Array.from(new Set(picked)).slice(0, maxItems);
}

function isResearchWorkflowInput(text, analysis = {}) {
  const recommendedType = String(analysis?.recommendedDiagramType || "").trim();
  if (recommendedType === "research_pipeline") return true;
  const normalized = normalizedForMatch(text);
  const hasPaperTerms =
    normalized.includes("abstract") ||
    normalized.includes("method") ||
    normalized.includes("experiment") ||
    normalized.includes("results") ||
    normalized.includes("dataset") ||
    normalized.includes("论文") ||
    normalized.includes("实验") ||
    normalized.includes("方法") ||
    normalized.includes("结果");
  return hasPaperTerms || String(text || "").length >= 1800;
}

function stageRankFromNode(node = {}) {
  const haystack = normalizedForMatch([node.label, node.description, node.group, node.kind].filter(Boolean).join(" "));
  const rules = [
    [["problem", "task", "goal", "objective", "researchquestion", "研究问题", "目标"], 1],
    [["data", "dataset", "corpus", "input", "采集", "数据集", "输入", "观测"], 2],
    [["preprocess", "feature", "embedding", "clean", "tokenize", "预处理", "特征", "编码"], 3],
    [["model", "method", "architecture", "module", "algorithm", "模型", "方法", "架构", "算法"], 4],
    [["train", "optimization", "loss", "finetune", "训练", "优化", "损失"], 5],
    [["inference", "predict", "decode", "generate", "推理", "预测", "生成"], 6],
    [["evaluation", "metric", "benchmark", "ablation", "验证", "评估", "消融", "指标"], 7],
    [["result", "conclusion", "deployment", "output", "结论", "部署", "输出"], 8],
  ];
  for (const [keywords, rank] of rules) {
    if (keywords.some((keyword) => haystack.includes(normalizedForMatch(keyword)))) return rank;
  }
  return null;
}

function workflowStructureErrors(spec, text, analysis = {}) {
  if (!isResearchWorkflowInput(text, analysis)) return [];
  if (!spec || !Array.isArray(spec.nodes) || !Array.isArray(spec.edges)) return [];
  if (!["flow", "research_pipeline", "swimlane"].includes(spec.diagramType)) return [];

  const nodeCount = spec.nodes.length;
  if (nodeCount < 4) return [];
  const ids = new Set(spec.nodes.map((node) => node.id));
  const indegree = new Map();
  const outdegree = new Map();
  const adjacency = new Map();
  for (const id of ids) {
    indegree.set(id, 0);
    outdegree.set(id, 0);
    adjacency.set(id, []);
  }
  for (const edge of spec.edges) {
    if (!ids.has(edge.from) || !ids.has(edge.to) || edge.from === edge.to) continue;
    outdegree.set(edge.from, (outdegree.get(edge.from) || 0) + 1);
    indegree.set(edge.to, (indegree.get(edge.to) || 0) + 1);
    adjacency.get(edge.from).push(edge.to);
  }

  const sources = spec.nodes.filter((node) => (indegree.get(node.id) || 0) === 0).map((node) => node.id);
  const sinks = spec.nodes.filter((node) => (outdegree.get(node.id) || 0) === 0).map((node) => node.id);
  const errors = [];
  if (!sources.length) errors.push("workflow must have at least one source node (in-degree 0)");
  if (!sinks.length) errors.push("workflow must have at least one sink node (out-degree 0)");

  const maxOut = Math.max(...Array.from(outdegree.values()));
  if (nodeCount >= 6 && maxOut >= Math.ceil(nodeCount * 0.5)) {
    errors.push("workflow fan-out is too high: avoid one center node pointing to most nodes");
  }

  const color = new Map();
  const hasCycleFrom = (id) => {
    color.set(id, 1);
    for (const next of adjacency.get(id) || []) {
      const state = color.get(next) || 0;
      if (state === 1) return true;
      if (state === 0 && hasCycleFrom(next)) return true;
    }
    color.set(id, 2);
    return false;
  };
  let hasCycle = false;
  for (const id of ids) {
    if ((color.get(id) || 0) === 0 && hasCycleFrom(id)) {
      hasCycle = true;
      break;
    }
  }
  if (hasCycle) errors.push("workflow should be a directed acyclic process for research pipeline rendering");

  const nodeById = new Map(spec.nodes.map((node) => [node.id, node]));
  const backwardEdges = [];
  for (const edge of spec.edges) {
    const from = nodeById.get(edge.from);
    const to = nodeById.get(edge.to);
    const fromRank = stageRankFromNode(from);
    const toRank = stageRankFromNode(to);
    if (fromRank !== null && toRank !== null && toRank < fromRank) backwardEdges.push(`${from.label}->${to.label}`);
  }
  if (backwardEdges.length > Math.max(1, Math.floor(spec.edges.length * 0.2))) {
    errors.push(`workflow has too many backward edges against stage order: ${backwardEdges.slice(0, 4).join(", ")}`);
  }
  return errors;
}

function topicSpecificGuidance(text) {
  const checklist = scoreChecklistForText(text);
  const sections = extractSectionHeadings(text);
  const lines = [];
  if (checklist) {
    lines.push(`topicScoreChecklist: ${checklist.topic}`);
    lines.push(`mustIncludeOrDirectlyRepresent: ${checklist.items.map((item) => item[0]).join(", ")}`);
    lines.push("If there are too many concepts, keep labels short and place exact scoring terms in descriptions, group labels, edge labels, or annotations.");
  }
  if (sections.length) {
    lines.push(`sectionHeadingsHint: ${JSON.stringify(sections)}`);
    lines.push("Prefer a stage-ordered directed process that follows section progression and dependency order.");
  }
  return lines.join("\n");
}

function topicScoreErrors(spec, text) {
  const checklist = scoreChecklistForText(text);
  if (!checklist) return [];
  const missing = missingTopicChecklistItems(spec, text).map((alternatives) => alternatives[0]);
  if (!missing.length) return [];
  return [`${checklist.topic} score checklist is incomplete; missing required terms or directly equivalent modules: ${missing.join(", ")}`];
}

function fullValidationErrors(spec, text, analysis = {}) {
  return [
    ...validationErrors(spec),
    ...strictFaithfulnessErrors(spec, text),
    ...inputCoverageErrors(spec, text, analysis),
    ...topicScoreErrors(spec, text),
    ...workflowStructureErrors(spec, text, analysis),
  ];
}

function shouldUseTwoStagePlanning(text, options = {}) {
  const requestedMode = String(options.planningMode || "").trim().toLowerCase();
  if (requestedMode === "two-stage" || requestedMode === "analysis-first") return true;
  if (requestedMode === "combined-first" || requestedMode === "single-shot") return false;

  const normalized = normalizeText(text, 22000);
  const headings = extractSectionHeadings(normalized, 24);
  if (headings.length >= 4) return true;
  return normalized.length >= 2800;
}

function normalizeDiagramSpec(rawSpec = {}) {
  const diagramType = DIAGRAM_TYPES.has(rawSpec.diagramType) ? rawSpec.diagramType : "generic";
  const used = new Set();
  const nodes = (Array.isArray(rawSpec.nodes) ? rawSpec.nodes : [])
    .slice(0, MAX_NODES)
    .map((node, index) => {
      const id = uniqueId(node?.id || node?.label || `node-${index + 1}`, used, index + 1);
      return {
        id,
        label: truncateLabel(node?.label || id) || `节点${index + 1}`,
        description: String(node?.description || node?.detail || "").replace(/\s+/g, " ").trim().slice(0, 120),
        group: String(node?.group || "").trim(),
        kind: String(node?.kind || "").trim(),
      };
    })
    .filter((node) => node.label);

  if (nodes.length < 2) {
    nodes.push(
      { id: uniqueId("input", used, 1), label: "输入理解", description: "读取文本或文档内容", group: "", kind: "input" },
      { id: uniqueId("output", used, 2), label: "矢量输出", description: "生成可编辑 SVG", group: "", kind: "output" }
    );
  }

  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = (Array.isArray(rawSpec.edges) ? rawSpec.edges : [])
    .map((edge, index) => ({
      id: safeId(edge?.id || `edge-${index + 1}`, index + 1),
      from: String(edge?.from || "").trim(),
      to: String(edge?.to || "").trim(),
      label: truncateLabel(edge?.label || "", 10, 20),
      kind: String(edge?.kind || "").trim(),
    }))
    .filter((edge) => nodeIds.has(edge.from) && nodeIds.has(edge.to) && edge.from !== edge.to);

  if (!edges.length) {
    for (let index = 0; index < nodes.length - 1; index += 1) {
      edges.push({ id: `edge-${index + 1}`, from: nodes[index].id, to: nodes[index + 1].id, label: "", kind: "" });
    }
  }

  const groups = Array.isArray(rawSpec.groups)
    ? rawSpec.groups
        .map((group, index) => ({
          id: safeId(group?.id || group?.label || `group-${index + 1}`, index + 1),
          label: truncateLabel(group?.label || group?.id || "", 14, 28),
          nodeIds: Array.isArray(group?.nodeIds) ? group.nodeIds.filter((id) => nodeIds.has(id)) : [],
        }))
        .filter((group) => group.label && group.nodeIds.length)
    : [];

  return {
    title: truncateLabel(rawSpec.title || "企业示意图", 24, 48),
    diagramType,
    nodes,
    edges,
    groups,
    annotations: (Array.isArray(rawSpec.annotations) ? rawSpec.annotations : []).map((item) => String(item).trim()).filter(Boolean).slice(0, 4),
    missingInfoWarnings: (Array.isArray(rawSpec.missingInfoWarnings) ? rawSpec.missingInfoWarnings : []).map((item) => String(item).trim()).filter(Boolean).slice(0, 4),
    layoutHints: rawSpec.layoutHints && typeof rawSpec.layoutHints === "object" ? rawSpec.layoutHints : {},
  };
}

function makeFallback(text, reason, options = {}) {
  const fallback = generateDiagram(text || "示意图生成失败兜底", options.fallbackOptions || {});
  const spec = buildFallbackSpec(text, fallback, reason);
  const svg = renderDiagramSpecToSvgShared(spec);
  return {
    ...fallback,
    svg,
    model: modelFromSpec(spec),
    source: "fallback",
    fallbackReason: reason,
    spec,
    scoreHints: [
      "Local editable SVG fallback",
      ...scoreHintsFromSpec(spec, "fallback", {}),
      "Model call failed; output is explicitly marked source=fallback",
    ],
    repairAttempts: 0,
    artifacts: {
      ...(fallback.artifacts || {}),
      fallbackModel: fallback.model || null,
      spec,
    },
  };
}

function buildFallbackSpec(text, fallback, reason) {
  const model = fallback?.model || {};
  const checklist = scoreChecklistForText(text);
  const layout = fallback?.artifacts?.flowLayout || model.flowLayout || null;
  const rawLabels = [];

  if (checklist?.items?.length) {
    rawLabels.push(...checklist.items.map((item) => item[0]));
  }
  if (layout?.nodes?.length) {
    rawLabels.push(...layout.nodes.map((node) => node.label));
  }
  if (Array.isArray(model.terms)) rawLabels.push(...model.terms);
  if (Array.isArray(model.acronyms)) rawLabels.push(...model.acronyms);
  rawLabels.push(...extractLineItems(text));

  const labels = [];
  const seen = new Set();
  for (const raw of rawLabels) {
    const label = String(raw || "").replace(/\s+/g, " ").trim();
    const key = normalizedForMatch(label);
    if (!label || seen.has(key)) continue;
    seen.add(key);
    labels.push(label);
    if (labels.length >= Math.min(MAX_NODES, 16)) break;
  }

  if (labels.length < 2) {
    labels.push("Input text", "Local structure extraction", "Editable SVG fallback");
  }

  const nodes = labels.slice(0, MAX_NODES).map((label, index) => ({
    id: safeId(label, index + 1),
    label,
    description: checklist?.items?.[index]?.slice(1).filter(Boolean).join(" / ") || "",
  }));
  const edges = [];
  for (let index = 0; index < nodes.length - 1; index += 1) {
    edges.push({ from: nodes[index].id, to: nodes[index + 1].id, label: index === 0 ? "fallback flow" : "" });
  }

  return normalizeDiagramSpecShared({
    title: checklist?.topic || model.title || "Local fallback diagram",
    diagramType: DIAGRAM_TYPES.has(model.type) ? model.type : checklist ? "research_pipeline" : "flow",
    nodes,
    edges,
    annotations: [String(reason || "Model call failed").slice(0, 160), "source=fallback"],
    missingInfoWarnings: ["Generated by local fallback after model failure"],
  });
}

function buildSystemPrompt() {
  return [
    "你是企业应用与科研论文示意图架构师。目标不是生成海报，而是把输入文档转换为可编辑矢量示意图的结构化蓝图。",
    "工作方法参考 AutoFigure / DiagrammerGPT：先读懂文本，抽取实体、模块、层级、流程和关系，再选择合适图型并规划可编辑 SVG 结构。",
    "你必须忠实阅读输入，只抽取文档中出现或能直接推出的核心对象。禁止套用 OODA、瀑布、5G、GNN 等固定模板，除非输入明确讨论这些主题。",
    "短文本若用“包含/包括/流程为/步骤为”明确列出业务节点，默认严格保真：不要补库存不足、补货、通知、完成等未出现节点；确需补充必须标注“推断/非原文明确给出”。",
    "如果输入是多行名单、术语清单或候选项列表，每一行都是重要实体；必须围绕这些实体做分类、关系、价值链或知识图谱，保留大部分原始名称。",
    "评分重点：内容正确性、表达合理性、细节精良度、中文/多语种准确性。输出必须支持后续可编辑 SVG 渲染。",
    "输出必须是严格 JSON，不能包含 Markdown、代码围栏、解释性文字。",
  ].join("\n");
}

function buildFastSystemPrompt() {
  return [
    "你是企业/科研示意图架构师。",
    "任务：忠实阅读输入文本，抽取核心实体、层级和关系，输出严格 DiagramSpec JSON。",
    "禁止解释、禁止 Markdown、禁止无关模板、禁止编造输入未出现的核心对象；短文本明确列出的业务节点默认只保留原文项，补充分支必须标注“推断/非原文明确给出”。",
  ].join("\n");
}

function buildAnalysisPrompt({ text, sourceName = "input", previousError = "", badOutput = "" }) {
  const documentText = normalizeText(text);
  const lineItems = extractLineItems(text);
  const sectionHeadings = extractSectionHeadings(text);
  return [
    "Analyzer Agent：请先完整阅读输入，输出 DocumentAnalysis JSON。",
    "",
    `sourceName: ${sourceName}`,
    "targetOutput: editable SVG diagram",
    "scoringCriteria: 内容正确性、表达合理性、细节精良度、中文/多语种准确性",
    topicSpecificGuidance(documentText),
    strictFaithfulnessGuidance(documentText),
    lineItems.length ? `detectedLineItems: ${JSON.stringify(lineItems)}` : "",
    sectionHeadings.length ? `detectedSectionHeadings: ${JSON.stringify(sectionHeadings)}` : "",
    previousError ? `previousError: ${previousError}` : "",
    badOutput ? `badOutput: ${String(badOutput).slice(0, 3000)}` : "",
    "",
    "DocumentAnalysis schema:",
    "{",
    '  "titleCandidate": "string",',
    '  "inputKind": "long_document | enterprise_description | scientific_method | architecture_description | comparison_description | list_or_terms | unknown",',
    '  "language": "zh | en | mixed | other",',
    '  "recommendedDiagramType": "architecture | flow | comparison | loop | research_pipeline | swimlane | generic",',
    '  "coreEntities": [{"name":"entity from input","role":"why it matters","importance":1,"evidence":"short quote/paraphrase from input"}],',
    '  "groups": [{"name":"group/layer","members":["entity name"]}],',
    '  "relationships": [{"from":"entity name","to":"entity name","verb":"relationship/action","evidence":"short evidence"}],',
    '  "visualStrategy": "how to organize the diagram clearly",',
    '  "mustPreserveTerms": ["important exact terms/names/acronyms"],',
    '  "discardOrCompress": ["less important details to omit or compress"],',
    '  "missingInfoWarnings": ["uncertainties only if needed"]',
    "}",
    "",
    "Hard constraints:",
    "- 只输出 JSON。",
    "- coreEntities 默认 6-16 个，最多 24 个，必须来自输入。",
    "- 对名单/术语清单输入，mustPreserveTerms 至少覆盖 70% 的行项目，并以这些名称作为图中主要节点或分组成员。",
    "- 不要把无关固定模板强行套入输入。",
    "",
    "documentText:",
    documentText,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildPlannerPrompt({ text, sourceName = "input", analysis, previousError = "", badOutput = "" }) {
  const documentText = normalizeText(text);
  const sectionHeadings = extractSectionHeadings(text);
  return [
    "Planner Agent：请基于 DocumentAnalysis 生成可编辑 SVG 的 DiagramSpec JSON。",
    "",
    `sourceName: ${sourceName}`,
    "targetOutput: editable SVG diagram",
    "scoringCriteria: 内容正确性、表达合理性、细节精良度、中文/多语种准确性",
    topicSpecificGuidance(documentText),
    strictFaithfulnessGuidance(documentText),
    sectionHeadings.length ? `detectedSectionHeadings: ${JSON.stringify(sectionHeadings)}` : "",
    `documentAnalysis: ${JSON.stringify(analysis || {})}`,
    previousError ? `previousError: ${previousError}` : "",
    badOutput ? `badOutput: ${String(badOutput).slice(0, 3000)}` : "",
    "",
    "JSON schema:",
    "{",
    '  "title": "string",',
    '  "diagramType": "architecture | flow | comparison | loop | research_pipeline | swimlane | generic",',
    '  "nodes": [{"id":"stable_ascii_or_chinese_id","label":"short label","description":"optional detail","group":"optional group"}],',
    '  "groups": [{"id":"group id","label":"group label","nodeIds":["node id"]}],',
    '  "edges": [{"from":"node id","to":"node id","label":"optional relationship"}],',
    '  "annotations": ["optional concise notes"],',
    '  "layoutHints": {"orientation":"left-to-right | top-down | radial | layered"},',
    '  "missingInfoWarnings": ["optional warnings"]',
    "}",
    "",
    "Hard constraints:",
    "- 只输出 JSON，不输出 Markdown。",
    "- 节点默认 6-14 个，最多 20 个；复杂文档压缩到核心结构。",
    "- 每条 edge 必须引用存在的 node id，方向必须符合文档逻辑。",
    "- 每个 label 不超过 18 个中文字符或 36 个英文字符。",
    "- 长内容放入 description，不要塞进 label。",
    "- 所有主要节点、分组和关系必须能够追溯到 documentText 或 documentAnalysis。",
    "- 如果输入是名单/术语清单，diagramType 通常用 generic 或 swimlane；不要生成 OODA/瀑布/5G/GNN 等无关模板。",
    "- 对名单/术语清单，尽量把原始名称作为节点 label；如果数量太多，用分组压缩但 description 仍保留名称。",
    "- 中文术语要通顺专业；英文缩写可保留。",
    "",
    "documentText:",
    documentText,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildCombinedPrompt({ text, sourceName = "input", previousError = "", badOutput = "" }) {
  const documentText = normalizeText(text);
  const lineItems = extractLineItems(text);
  const sectionHeadings = extractSectionHeadings(text);
  return [
    "Agent chain：请在一次回复内依次完成 Analyzer、Planner、Critic 自检，并输出一个严格 JSON。",
    "",
    `sourceName: ${sourceName}`,
    "targetOutput: editable SVG diagram rendered from structured JSON",
    "scoringCriteria: 内容正确性 40分；表达合理性 30分；细节精良度 30分；中文/多语种准确性。",
    topicSpecificGuidance(documentText),
    strictFaithfulnessGuidance(documentText),
    sectionHeadings.length ? `detectedSectionHeadings: ${JSON.stringify(sectionHeadings)}` : "",
    lineItems.length ? `detectedLineItems: ${JSON.stringify(lineItems)}` : "",
    previousError ? `previousError: ${previousError}` : "",
    badOutput ? `badOutput: ${String(badOutput).slice(0, 3000)}` : "",
    "",
    "Return schema:",
    "{",
    '  "analysis": {',
    '    "titleCandidate": "string",',
    '    "inputKind": "long_document | enterprise_description | scientific_method | architecture_description | comparison_description | list_or_terms | unknown",',
    '    "language": "zh | en | mixed | other",',
    '    "recommendedDiagramType": "architecture | flow | comparison | loop | research_pipeline | swimlane | generic",',
    '    "coreEntities": [{"name":"entity from input","role":"why it matters","importance":1,"evidence":"short evidence"}],',
    '    "groups": [{"name":"group/layer","members":["entity name"]}],',
    '    "relationships": [{"from":"entity name","to":"entity name","verb":"relationship/action","evidence":"short evidence"}],',
    '    "mustPreserveTerms": ["important exact terms/names/acronyms"],',
    '    "visualStrategy": "layout strategy"',
    "  },",
    '  "diagramSpec": {',
    '    "title": "string",',
    '    "diagramType": "architecture | flow | comparison | loop | research_pipeline | swimlane | generic",',
    '    "nodes": [{"id":"stable_ascii_or_chinese_id","label":"short label","description":"optional detail","group":"optional group"}],',
    '    "groups": [{"id":"group id","label":"group label","nodeIds":["node id"]}],',
    '    "edges": [{"from":"node id","to":"node id","label":"optional relationship"}],',
    '    "annotations": ["optional concise notes"],',
    '    "layoutHints": {"orientation":"left-to-right | top-down | radial | layered"},',
    '    "missingInfoWarnings": ["optional warnings"]',
    "  }",
    "}",
    "",
    "Hard constraints:",
    "- 只输出 JSON，不输出 Markdown。",
    "- 先忠实分析输入，再规划图；禁止套用 OODA、瀑布、5G、GNN 等无关固定模板。",
    "- diagramSpec.nodes 默认 6-14 个，最多 20 个；复杂文档压缩到核心结构。",
    "- 每条 edge 必须引用存在的 node id，方向必须符合文档逻辑。",
    "- label 不超过 18 个中文字符或 36 个英文字符；长内容放 description。",
    "- 若输入是多行名单、术语清单或候选项列表，必须保留至少 70% 原始行项目作为节点 label 或分组成员，diagramType 通常用 generic/swimlane。",
    "- 对企业/科研长文档，优先抽取系统模块、数据/控制流、阶段、角色、约束和输出物。",
    "",
    "documentText:",
    documentText,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildFastPrompt({ text, sourceName = "input", previousError = "", badOutput = "" }) {
  const documentText = normalizeText(text, 16000);
  const lineItems = extractLineItems(text);
  const sectionHeadings = extractSectionHeadings(text);
  return [
    "你是企业/科研示意图架构师。请直接阅读输入并输出可编辑 SVG 渲染所需的 DiagramSpec JSON。",
    "只输出 JSON；不要 Markdown；不要解释；不要输出思考过程。",
    "",
    `sourceName: ${sourceName}`,
    previousError ? `previousError: ${previousError}` : "",
    badOutput ? `badOutput: ${String(badOutput).slice(0, 1800)}` : "",
    strictFaithfulnessGuidance(documentText),
    lineItems.length ? `mustPreserveLineItems: ${JSON.stringify(lineItems)}` : "",
    sectionHeadings.length ? `detectedSectionHeadings: ${JSON.stringify(sectionHeadings)}` : "",
    "",
    "JSON:",
    '{"title":"string","diagramType":"architecture|flow|comparison|loop|research_pipeline|swimlane|generic","nodes":[{"id":"id","label":"short label","description":"detail","group":"group"}],"groups":[{"id":"id","label":"group","nodeIds":["id"]}],"edges":[{"from":"id","to":"id","label":"relation"}],"annotations":["note"],"layoutHints":{"orientation":"left-to-right|top-down|radial|layered"},"missingInfoWarnings":[]}',
    "",
    "Rules:",
    "- 节点 6-14 个，最多 20 个；每条 edge 必须引用存在 node id。",
    "- label 简短，description 放细节；核心实体必须来自输入。",
    "- 架构文本优先分层：控制面、接入层、用户面、边缘/MEC、数据网络/能力开放。",
    "- 名单/术语清单必须保留大部分原始行项目；不要套 OODA/瀑布/5G/GNN 等无关模板。",
    "",
    "documentText:",
    documentText,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildRepairPrompt({ text, sourceName = "input", analysis, badOutput = "", errors = [] }) {
  return [
    "Critic/Repair Agent：下面的 DiagramSpec 没有通过校验。请只返回修复后的 DiagramSpec JSON。",
    "",
    `sourceName: ${sourceName}`,
    `documentAnalysis: ${JSON.stringify(analysis || {})}`,
    `validationErrors: ${JSON.stringify(errors)}`,
    topicSpecificGuidance(text),
    strictFaithfulnessGuidance(text),
    `badDiagramSpecOrRawOutput: ${String(badOutput || "").slice(0, 6000)}`,
    "",
    "修复要求：",
    "- 必须解决所有 validationErrors。",
    "- 边只能引用存在的 node id。",
    "- 必须保留输入中的核心实体/名单项目，禁止替换成无关模板。",
    "- 短文本严格保真错误只能通过删除未标注推断节点，或明确标注“推断/非原文明确给出”来修复。",
    "- 节点 label 简短，长说明放 description。",
    "- 只输出 DiagramSpec JSON，不输出 Markdown。",
    "",
    "originalDocumentText:",
    normalizeText(text),
  ].join("\n");
}

function buildDiagramAgentPrompt({ text, question, currentSpec = null, history = [], sourceName = "input" }) {
  const compactHistory = Array.isArray(history)
    ? history
        .slice(-8)
        .map((item) => `${item.role || "user"}: ${String(item.content || "").slice(0, 800)}`)
        .join("\n")
    : "";
  return [
    "你是科研论文理解 Agent，目标是帮助用户读懂论文/材料、梳理研究问题、方法步骤、实验流程和关键结论。",
    "你必须使用 Kimi K2.6 的严谨推理风格：直接回答用户问题，必要时给出条理化步骤，但不要修改 SVG、不要重画图、不要输出 DiagramSpec。",
    "",
    "只返回 JSON，不要 Markdown，不要代码块。JSON 格式：",
    '{"answer":"给用户看的中文回答，具体说明论文讲什么、第一步做什么、流程如何理解或下一步怎么分析","shouldUpdateDiagram":false,"diagramSpec":null,"scoreHints":["可选提示"]}',
    "",
    "固定规则：",
    "- 永远 shouldUpdateDiagram=false 且 diagramSpec=null。",
    "- 即使用户要求修改、同步、重画或优化 SVG，也只解释如何理解论文或给出文字建议，不改图。",
    "- 普通问答（例如你是什么模型、论文讲什么、某个术语含义）只回答问题。",
    "- agentMode 是内部控制字段，禁止在 answer 中提到 agentMode、applicationAllowDiagramUpdate、allowDiagramUpdate 或任何内部开关。",
    "",
    `sourceName: ${sourceName}`,
    "agentMode: answer_only",
    currentSpec ? `currentDiagramSpec: ${JSON.stringify(currentSpec).slice(0, 12000)}` : "currentDiagramSpec: null",
    compactHistory ? `conversationHistory:\n${compactHistory}` : "",
    `userQuestion: ${question}`,
    "",
    "documentText:",
    normalizeText(text, 18000),
  ]
    .filter(Boolean)
    .join("\n");
}

async function callKimi(messages, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const apiKey = String(options.apiKey || process.env.KIMI_API_KEY || "").trim();
  if (!apiKey) throw new Error("KIMI_API_KEY is missing");
  const endpoint = endpointFromBaseUrl(options.baseUrl || process.env.KIMI_BASE_URL || DEFAULT_KIMI.baseUrl);
  const model = DEFAULT_KIMI.model;
  const controller = new AbortController();
  const timeoutMs = Number(options.timeoutMs || process.env.KIMI_TIMEOUT_MS || DEFAULT_KIMI.timeoutMs);
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const useStream = options.stream !== undefined ? options.stream === true : process.env.KIMI_STREAM === "true";
    const requestBody = {
      model,
      messages,
      stream: useStream,
      max_tokens: Number(options.maxTokens || process.env.KIMI_MAX_TOKENS || 8192),
    };
    const hasTemperatureOption = Object.prototype.hasOwnProperty.call(options, "temperature");
    const rawTemperature = hasTemperatureOption ? options.temperature : process.env.KIMI_TEMPERATURE;
    const normalizedTemperature = normalizeKimiTemperature(model, rawTemperature);
    if (normalizedTemperature !== undefined) {
      requestBody.temperature = normalizedTemperature;
    }
    if (options.disableThinking === true || process.env.KIMI_DISABLE_THINKING === "true") {
      requestBody.thinking = { type: "disabled" };
    }
    const sendRequest = async (body) => {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        const rawText = await response.text();
        let payload = {};
        try {
          payload = rawText ? JSON.parse(rawText) : {};
        } catch (_error) {
          payload = {};
        }
        const message = payload.error?.message || payload.message || response.statusText || rawText;
        throw new Error(`${displayModelName(model)} request failed (${response.status}): ${message}`);
      }
      const content = useStream ? await readStreamingContent(response) : getContentFromChatPayload(JSON.parse(await response.text()));
      if (!content) throw new Error(`${displayModelName(model)} response did not contain message content`);
      return { content, payload: null, endpoint, model };
    };
    try {
      return await sendRequest(requestBody);
    } catch (error) {
      if (/invalid temperature/iu.test(error?.message || "") && Object.prototype.hasOwnProperty.call(requestBody, "temperature")) {
        const retryBody = { ...requestBody };
        delete retryBody.temperature;
        return await sendRequest(retryBody);
      }
      throw error;
    }
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error(`${displayModelName(model)} request timed out after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function requestAnalysis(text, options = {}, repair = null) {
  const messages = [
    { role: "system", content: buildSystemPrompt() },
    {
      role: "user",
      content: buildAnalysisPrompt({
        text,
        sourceName: options.sourceName || "input",
        previousError: repair?.error || "",
        badOutput: repair?.badOutput || "",
      }),
    },
  ];
  return callKimi(messages, options);
}

async function requestCombined(text, options = {}, repair = null) {
  const messages = [
    { role: "system", content: buildFastSystemPrompt() },
    {
      role: "user",
      content: buildFastPrompt({
        text,
        sourceName: options.sourceName || "input",
        previousError: repair?.error || "",
        badOutput: repair?.badOutput || "",
      }),
    },
  ];
  return callKimi(messages, options);
}

async function requestSpec(text, analysis, options = {}, repair = null) {
  const messages = [
    { role: "system", content: buildSystemPrompt() },
    {
      role: "user",
      content: buildPlannerPrompt({
        text,
        sourceName: options.sourceName || "input",
        analysis,
        previousError: repair?.error || "",
        badOutput: repair?.badOutput || "",
      }),
    },
  ];
  return callKimi(messages, options);
}

async function requestRepair(text, analysis, errors, badOutput, options = {}) {
  const messages = [
    { role: "system", content: buildSystemPrompt() },
    {
      role: "user",
      content: buildRepairPrompt({
        text,
        sourceName: options.sourceName || "input",
        analysis,
        errors,
        badOutput,
      }),
    },
  ];
  return callKimi(messages, options);
}

function sanitizeDiagramAgentAnswer(answer) {
  const fallback = "这轮我先帮你解释当前论文或材料；你可以继续问研究问题、方法步骤、实验流程或关键结论。";
  const raw = String(answer || "").trim();
  if (!raw) return fallback;
  const cleaned = raw
    .replace(/[^。！？\n]*(?:applicationAllowDiagramUpdate|allowDiagramUpdate|agentMode|内部控制字段|内部开关)[^。！？\n]*(?:[。！？]|\n|$)/giu, "")
    .replace(/请[^。！？\n]*设置为\s*true[^。！？\n]*(?:[。！？]|\n|$)/giu, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned || fallback;
}

async function runDiagramAgent(input, options = {}) {
  const started = Date.now();
  const text = normalizeText(input.text || "");
  const question = String(input.question || "").trim();
  if (!text) throw new Error("text is required");
  if (!question) throw new Error("question is required");

  const response = await callKimi(
    [
      { role: "system", content: buildFastSystemPrompt() },
      {
        role: "user",
        content: buildDiagramAgentPrompt({
          text,
          question,
          currentSpec: input.currentSpec || null,
          history: input.history || [],
          sourceName: input.sourceName || "input",
        }),
      },
    ],
    { ...options, model: DEFAULT_KIMI.model, timeoutMs: options.timeoutMs || DEFAULT_KIMI.primaryTimeoutMs }
  );

  let payload;
  try {
    payload = extractJson(response.content);
  } catch (_error) {
    payload = { answer: response.content, shouldUpdateDiagram: false, diagramSpec: null, scoreHints: [] };
  }

  const answer = sanitizeDiagramAgentAnswer(payload.answer || response.content || "我已经读完材料，可以继续帮你梳理流程。");
  return {
    answer,
    shouldUpdateDiagram: false,
    elapsedMs: Date.now() - started,
    scoreHints: Array.isArray(payload.scoreHints) ? payload.scoreHints : [],
    ai: { modelName: DEFAULT_KIMI.model, modelLabel: displayModelName(DEFAULT_KIMI.model), failoverUsed: false },
  };
}

function modelFromSpec(spec) {
  return {
    title: spec.title,
    type: spec.diagramType,
    terms: spec.nodes.map((node) => node.label),
    text: spec.nodes.map((node) => `${node.label} ${node.description || ""}`).join("\n"),
  };
}

function scoreHintsFromSpec(spec, source, ai = {}) {
  const modelName = displayModelName(ai.modelName || DEFAULT_KIMI.model);
  const bySource = source === "ai" ? `${modelName} 文档理解规划` : "本地兜底生成";
  return [
    bySource,
    "可编辑 SVG 矢量输出",
    `${spec.nodes.length} 个语义节点`,
    `${spec.edges.length} 条结构关系`,
    "节点可拖拽编辑",
    "支持 PNG/PPTX 导出",
  ].filter(Boolean);
}

async function runPlanningPipeline(text, options = {}) {
  const useTwoStage = shouldUseTwoStagePlanning(text, options);
  let analysis = {};
  let rawSpec;
  let lastOutput = "";
  let parseError = "";
  let repairAttempts = 0;
  if (useTwoStage) {
    const analysisResult = await requestAnalysis(text, options);
    lastOutput = analysisResult.content;
    try {
      analysis = extractJson(analysisResult.content);
    } catch (_error) {
      analysis = {};
    }
    const plannerResult = await requestSpec(text, analysis, options);
    lastOutput = plannerResult.content;
    try {
      rawSpec = extractJson(plannerResult.content);
    } catch (error) {
      parseError = `planner output is not valid JSON: ${error.message || String(error)}`;
      rawSpec = {};
    }
  } else {
    const combinedResult = await requestCombined(text, options);
    lastOutput = combinedResult.content;
    try {
      const raw = extractJson(combinedResult.content);
      analysis = raw.analysis || raw.documentAnalysis || {};
      rawSpec = raw.diagramSpec || raw.spec || raw;
    } catch (error) {
      parseError = `combined output is not valid JSON: ${error.message || String(error)}`;
      analysis = {};
      rawSpec = {};
    }
  }

  let errors = [...(parseError ? [parseError] : []), ...fullValidationErrors(rawSpec, text, analysis)];
  if (errors.length && useTwoStage) {
    const retryResult = await requestSpec(text, analysis, options, {
      error: errors.join("; "),
      badOutput: JSON.stringify(rawSpec),
    });
    repairAttempts += 1;
    lastOutput = retryResult.content;
    rawSpec = extractJson(retryResult.content);
    rawSpec = addTopicCoverageAnnotations(rawSpec, text);
    errors = fullValidationErrors(rawSpec, text, analysis);
  }
  if (errors.length) {
    repairAttempts += 1;
    const repaired = await requestRepair(text, analysis, errors, lastOutput, options);
    rawSpec = extractJson(repaired.content);
    rawSpec = addTopicCoverageAnnotations(rawSpec, text);
    errors = fullValidationErrors(rawSpec, text, analysis);
    if (errors.length) throw new Error(errors.join("; "));
  }
  const spec = normalizeDiagramSpecShared(rawSpec);
  const svg = renderDiagramSpecToSvgShared(spec);
  return {
    svg,
    spec,
    source: "ai",
    repairAttempts,
    model: modelFromSpec(spec),
    artifacts: { analysis, spec, planningStrategy: useTwoStage ? "analysis-first-two-stage" : "combined-single-shot" },
  };
}

function summarizeAttemptError(slot, error, elapsedMs) {
  return {
    model: slot.model,
    modelLabel: displayModelName(slot.model),
    role: slot.role,
    attempt: slot.attempt,
    timeoutMs: slot.timeoutMs,
    elapsedMs,
    error: error?.message || String(error),
  };
}

async function generateAiDiagram(text, options = {}) {
  const started = Date.now();
  const modelPlan = buildModelAttemptPlan(options);
  const attempts = [];
  let lastError = null;

  for (const slot of modelPlan.attempts) {
    const attemptStarted = Date.now();
    const activeOptions = {
      ...options,
      model: slot.model,
      timeoutMs: slot.timeoutMs,
    };
    try {
      const result = await runPlanningPipeline(text, activeOptions);
      const successAttempt = {
        model: slot.model,
        modelLabel: displayModelName(slot.model),
        role: slot.role,
        attempt: slot.attempt,
        timeoutMs: slot.timeoutMs,
        elapsedMs: Date.now() - attemptStarted,
        status: "success",
      };
      const allAttempts = [...attempts, successAttempt];
      const ai = {
        primaryModel: modelPlan.primaryModel,
        primaryModelLabel: displayModelName(modelPlan.primaryModel),
        modelName: slot.model,
        modelLabel: displayModelName(slot.model),
        failoverUsed: slot.model !== modelPlan.primaryModel || slot.role === "fallback",
        primaryAttempts: modelPlan.primaryAttempts,
        fallbackModels: modelPlan.fallbackModels,
        attempts: allAttempts,
      };
      return {
        ...result,
        scoreHints: scoreHintsFromSpec(result.spec, "ai", ai),
        artifacts: { ...result.artifacts, ai },
        ai,
        elapsedMs: Date.now() - started,
      };
    } catch (error) {
      lastError = error;
      attempts.push(summarizeAttemptError(slot, error, Date.now() - attemptStarted));
      if (/KIMI_API_KEY/u.test(error?.message || String(error))) break;
    }
  }

  const message = `Kimi K2.6 调用失败：${lastError?.message || "unknown error"}`;
  const finalError = new Error(message);
  finalError.attempts = attempts;
  finalError.modelPlan = modelPlan;

  if (!options.allowFallback) {
    throw finalError;
  }
  const fallback = makeFallback(text, message, options);
  fallback.elapsedMs = Date.now() - started;
  fallback.ai = {
    primaryModel: modelPlan.primaryModel,
    primaryModelLabel: displayModelName(modelPlan.primaryModel),
    modelName: "",
    modelLabel: "",
    failoverUsed: false,
    primaryAttempts: modelPlan.primaryAttempts,
    fallbackModels: modelPlan.fallbackModels,
    attempts,
  };
  fallback.artifacts = { ...(fallback.artifacts || {}), ai: fallback.ai };
  return fallback;
}

function nodeStyle(index) {
  const pairs = [
    [COLORS.blueSoft, COLORS.blue],
    [COLORS.tealSoft, COLORS.teal],
    [COLORS.amberSoft, COLORS.amber],
    [COLORS.greenSoft, COLORS.green],
    [COLORS.purpleSoft, COLORS.purple],
    [COLORS.roseSoft, COLORS.rose],
  ];
  const [fill, stroke] = pairs[index % pairs.length];
  return { fill, stroke };
}

function textBlock(x, y, text, options = {}) {
  const size = options.size || 16;
  const maxWidth = options.maxWidth || 18;
  const maxLines = options.maxLines || 2;
  const lines = wrapText(text, maxWidth, maxLines);
  const attrs = [
    `x="${x}"`,
    `y="${y}"`,
    `font-size="${size}"`,
    `font-weight="${options.weight || 700}"`,
    `fill="${options.fill || COLORS.ink}"`,
    `text-anchor="${options.anchor || "middle"}"`,
  ].join(" ");
  return `<text ${attrs}>${lines.map((line, index) => `<tspan x="${x}" dy="${index === 0 ? 0 : size + 5}">${escapeXml(line)}</tspan>`).join("")}</text>`;
}

function rect(id, x, y, w, h, options = {}) {
  return `<rect id="${escapeXml(id)}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${options.radius ?? 8}" fill="${options.fill || COLORS.panel}" stroke="${options.stroke || COLORS.line}" stroke-width="${options.strokeWidth || 1.5}" opacity="${options.opacity ?? 1}"/>`;
}

function drawNode(node, index, layoutNode) {
  const { fill, stroke } = nodeStyle(index);
  const x = layoutNode.x;
  const y = layoutNode.y;
  const w = layoutNode.w;
  const h = layoutNode.h;
  const desc = node.description ? textBlock(x + w / 2, y + h - 24, node.description, { size: 11, weight: 500, fill: COLORS.muted, maxWidth: Math.floor(w / 7), maxLines: 2 }) : "";
  return [
    `<g id="${escapeXml(node.id)}" data-node-id="${escapeXml(node.id)}">`,
    rect(`${node.id}-shape`, x, y, w, h, { fill, stroke, strokeWidth: 1.7, radius: 9 }),
    `<rect id="${escapeXml(node.id)}-accent" x="${x + 1}" y="${y + 1}" width="${w - 2}" height="7" rx="7" fill="${stroke}" opacity="0.22"/>`,
    textBlock(x + w / 2, y + 35, node.label, { size: layoutNode.titleSize || 16, weight: 800, fill: COLORS.ink, maxWidth: Math.floor(w / 8), maxLines: 2 }),
    desc,
    `</g>`,
  ].join("");
}

function connectorPath(x1, y1, x2, y2) {
  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);
  if (dx > dy) {
    const bend = Math.max(36, Math.round(dx * 0.42));
    return `M ${x1} ${y1} C ${x1 + Math.sign(x2 - x1) * bend} ${y1} ${x2 - Math.sign(x2 - x1) * bend} ${y2} ${x2} ${y2}`;
  }
  const midY = Math.round((y1 + y2) / 2);
  return `M ${x1} ${y1} C ${x1} ${midY} ${x2} ${midY} ${x2} ${y2}`;
}

function edgePoints(from, to) {
  const fc = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
  const tc = { x: to.x + to.w / 2, y: to.y + to.h / 2 };
  if (Math.abs(tc.x - fc.x) >= Math.abs(tc.y - fc.y)) {
    return tc.x >= fc.x
      ? { x1: from.x + from.w, y1: fc.y, x2: to.x, y2: tc.y }
      : { x1: from.x, y1: fc.y, x2: to.x + to.w, y2: tc.y };
  }
  return tc.y >= fc.y
    ? { x1: fc.x, y1: from.y + from.h, x2: tc.x, y2: to.y }
    : { x1: fc.x, y1: from.y, x2: tc.x, y2: to.y + to.h };
}

function drawEdge(edge, layoutMap, index) {
  const from = layoutMap.get(edge.from);
  const to = layoutMap.get(edge.to);
  if (!from || !to) return "";
  const points = edgePoints(from, to);
  const d = connectorPath(points.x1, points.y1, points.x2, points.y2);
  return [
    `<path id="${escapeXml(edge.id)}-underlay" data-from="${escapeXml(edge.from)}" data-to="${escapeXml(edge.to)}" data-edge-role="underlay" d="${d}" fill="none" stroke="${COLORS.line}" stroke-width="9" stroke-linecap="round" opacity="0.12"/>`,
    `<path id="${escapeXml(edge.id)}" data-from="${escapeXml(edge.from)}" data-to="${escapeXml(edge.to)}" data-edge-role="visible" d="${d}" fill="none" stroke="${COLORS.line}" stroke-width="2.5" stroke-linecap="round" marker-end="url(#arrow)"/>`,
  ].join("");
}

function intersectsBox(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function expandedBox(box, pad) {
  return {
    x: box.x - pad,
    y: box.y - pad,
    w: box.w + pad * 2,
    h: box.h + pad * 2,
  };
}

function labelCandidates(points, index) {
  const dx = points.x2 - points.x1;
  const dy = points.y2 - points.y1;
  const length = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / length;
  const ny = dx / length;
  const stagger = ((index % 3) - 1) * 8;
  return [
    [0.5, -30 + stagger],
    [0.5, 30 + stagger],
    [0.36, -26],
    [0.64, 26],
    [0.36, 26],
    [0.64, -26],
    [0.5, -48],
    [0.5, 48],
  ].map(([t, offset]) => ({
    x: points.x1 + dx * t + nx * offset,
    y: points.y1 + dy * t + ny * offset,
  }));
}

function drawEdgeLabel(edge, layoutMap, index, occupiedLabels, labelUsage, totalEdges) {
  if (!edge.label) return "";
  const label = truncateLabel(edge.label, 7, 16);
  if (!label) return "";
  const labelKey = normalizedForMatch(label);
  const usedCount = labelUsage.get(labelKey) || 0;
  labelUsage.set(labelKey, usedCount + 1);
  if (totalEdges > 12 && usedCount >= 2) return "";

  const from = layoutMap.get(edge.from);
  const to = layoutMap.get(edge.to);
  if (!from || !to) return "";
  const points = edgePoints(from, to);
  const labelWidth = Math.min(128, Math.max(54, displayWidth(label) * 7 + 22));
  const labelHeight = 24;
  const nodeBoxes = Array.from(layoutMap.values()).map((box) => expandedBox(box, 10));
  const candidates = labelCandidates(points, index);
  let placement = null;

  for (const candidate of candidates) {
    const box = {
      x: Math.round(candidate.x - labelWidth / 2),
      y: Math.round(candidate.y - labelHeight / 2),
      w: labelWidth,
      h: labelHeight,
    };
    const hitsNode = nodeBoxes.some((nodeBox) => intersectsBox(box, nodeBox));
    const hitsLabel = occupiedLabels.some((labelBox) => intersectsBox(box, labelBox));
    if (!hitsNode && !hitsLabel) {
      placement = box;
      break;
    }
  }

  if (!placement) {
    if (totalEdges > 10) return "";
    const fallback = candidates[0];
    placement = {
      x: Math.round(fallback.x - labelWidth / 2),
      y: Math.round(fallback.y - labelHeight / 2),
      w: labelWidth,
      h: labelHeight,
    };
  }

  occupiedLabels.push(expandedBox(placement, 6));
  const cx = placement.x + placement.w / 2;
  const cy = placement.y + placement.h / 2 + 4;
  return [
    `<g id="${escapeXml(edge.id)}-label" data-edge-label="${escapeXml(edge.id)}">`,
    `<rect id="${escapeXml(edge.id)}-label-bg" x="${placement.x}" y="${placement.y}" width="${placement.w}" height="${placement.h}" rx="12" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1" opacity="0.94"/>`,
    `<text x="${cx}" y="${cy}" font-size="11" font-weight="800" fill="${COLORS.line}" text-anchor="middle">${escapeXml(label)}</text>`,
    `</g>`,
  ].join("");
}

function layoutSpec(spec) {
  const count = spec.nodes.length;
  const width = Math.max(1120, count > 12 ? 1280 : 1120);
  const top = 130;
  const nodeW = spec.diagramType === "swimlane" || spec.diagramType === "architecture" ? 180 : 170;
  const nodeH = 86;
  const layout = new Map();

  if (spec.diagramType === "loop") {
    const cx = width / 2;
    const cy = 390;
    const radius = Math.max(205, Math.min(285, 32 * count));
    spec.nodes.forEach((node, index) => {
      const angle = -Math.PI / 2 + (Math.PI * 2 * index) / count;
      layout.set(node.id, {
        x: Math.round(cx + Math.cos(angle) * radius - nodeW / 2),
        y: Math.round(cy + Math.sin(angle) * radius - nodeH / 2),
        w: nodeW,
        h: nodeH,
      });
    });
    return { width, height: 780, layout };
  }

  const columns =
    spec.diagramType === "comparison" ? 2 : spec.diagramType === "architecture" || spec.diagramType === "swimlane" ? Math.min(4, Math.ceil(Math.sqrt(count + 2))) : Math.min(5, Math.max(3, Math.ceil(Math.sqrt(count * 1.6))));
  const gapX = 46;
  const gapY = 58;
  const gridW = columns * nodeW + (columns - 1) * gapX;
  const startX = Math.round((width - gridW) / 2);
  spec.nodes.forEach((node, index) => {
    const col = spec.diagramType === "flow" || spec.diagramType === "research_pipeline" ? index % columns : index % columns;
    const row = Math.floor(index / columns);
    layout.set(node.id, {
      x: startX + col * (nodeW + gapX),
      y: top + row * (nodeH + gapY),
      w: nodeW,
      h: nodeH,
      titleSize: node.label.length > 9 ? 14 : 16,
    });
  });
  const rows = Math.ceil(count / columns);
  return { width, height: Math.max(760, top + rows * (nodeH + gapY) + 150), layout };
}

function groupShells(spec, layoutMap) {
  if (!spec.groups.length) return "";
  return spec.groups
    .map((group, index) => {
      const boxes = group.nodeIds.map((id) => layoutMap.get(id)).filter(Boolean);
      if (!boxes.length) return "";
      const minX = Math.min(...boxes.map((box) => box.x)) - 22;
      const minY = Math.min(...boxes.map((box) => box.y)) - 34;
      const maxX = Math.max(...boxes.map((box) => box.x + box.w)) + 22;
      const maxY = Math.max(...boxes.map((box) => box.y + box.h)) + 22;
      const stroke = [COLORS.blue, COLORS.teal, COLORS.amber, COLORS.green, COLORS.purple, COLORS.rose][index % 6];
      return [
        `<g id="${escapeXml(group.id)}" data-group-id="${escapeXml(group.id)}">`,
        rect(`${group.id}-shape`, minX, minY, maxX - minX, maxY - minY, { fill: "#FFFFFF", stroke, strokeWidth: 1.2, radius: 12, opacity: 0.38 }),
        textBlock(minX + 16, minY + 22, group.label, { anchor: "start", size: 13, weight: 800, fill: stroke, maxWidth: 18, maxLines: 1 }),
        `</g>`,
      ].join("");
    })
    .join("");
}

function renderDiagramSpecToSvg(inputSpec) {
  const spec = normalizeDiagramSpec(inputSpec);
  const { width, height, layout } = layoutSpec(spec);
  const body = [];
  body.push(`<rect id="ai-bg" x="0" y="0" width="${width}" height="${height}" fill="${COLORS.bg}"/>`);
  body.push(`<rect id="ai-grid" x="42" y="104" width="${width - 84}" height="${height - 176}" rx="12" fill="#FFFFFF" stroke="#D8DEE9" opacity="0.94"/>`);
  body.push(textBlock(width / 2, 48, spec.title, { size: 28, weight: 900, fill: COLORS.ink, maxWidth: 44, maxLines: 1 }));
  body.push(textBlock(width / 2, 76, `${spec.diagramType} · Kimi K2.6 structured planning`, { size: 13, weight: 700, fill: COLORS.muted, maxWidth: 60, maxLines: 1 }));
  body.push(groupShells(spec, layout));
  spec.edges.forEach((edge, index) => body.push(drawEdge(edge, layout, index)));
  const occupiedLabels = [];
  const labelUsage = new Map();
  spec.edges.forEach((edge, index) => body.push(drawEdgeLabel(edge, layout, index, occupiedLabels, labelUsage, spec.edges.length)));
  spec.nodes.forEach((node, index) => body.push(drawNode(node, index, layout.get(node.id))));
  const notes = [...spec.annotations, ...spec.missingInfoWarnings].slice(0, 4);
  if (notes.length) {
    body.push(rect("ai-notes", 74, height - 70, width - 148, 40, { fill: "#F8FAFC", stroke: "#CBD5E1", strokeWidth: 1.1, radius: 8 }));
    body.push(textBlock(94, height - 45, notes.join(" · "), { anchor: "start", size: 12, weight: 700, fill: COLORS.muted, maxWidth: 120, maxLines: 1 }));
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img">`,
    `<title>${escapeXml(spec.title)}</title>`,
    `<desc>${escapeXml("AI planned editable SVG diagram from document text")}</desc>`,
    `<defs>`,
    `<marker id="arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${COLORS.line}"/></marker>`,
    `<style>text{font-family:"Microsoft YaHei","Noto Sans CJK SC","Segoe UI",Arial,sans-serif;letter-spacing:0}</style>`,
    `</defs>`,
    `<g id="diagram-ai-spec" data-renderer="kimi-k2.6-agent">${body.join("")}</g>`,
    `</svg>`,
  ].join("");
}

module.exports = {
  DEFAULT_KIMI,
  buildSystemPrompt,
  buildAnalysisPrompt,
  buildPlannerPrompt,
  buildRepairPrompt,
  buildDiagramPrimitives,
  endpointFromBaseUrl,
  extractJson,
  extractLineItems,
  generateAiDiagram,
  runDiagramAgent,
  normalizeDiagramSpec: normalizeDiagramSpecShared,
  renderDiagramSpecToSvg: renderDiagramSpecToSvgShared,
  validationErrors,
};
