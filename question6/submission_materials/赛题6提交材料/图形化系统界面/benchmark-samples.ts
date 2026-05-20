// @ts-nocheck
const fs = require("node:fs");
const path = require("node:path");

const ENDPOINT = process.env.BENCHMARK_ENDPOINT || "http://localhost:4173/api/generate-diagram";
const REQUEST_TIMEOUT_MS = Number(process.env.BENCHMARK_SAMPLE_TIMEOUT_MS || 260000);
const DATASET_DIR = path.resolve(
  "E:/赛题6/赛题6 AI自动生成示意图_样例集/赛题6 AI自动生成示意图_样例集/dataset"
);
const REPORT_DIR = path.resolve(__dirname, "reports");
const JSON_REPORT = path.join(REPORT_DIR, "benchmark-samples.json");
const MARKDOWN_REPORT = path.join(REPORT_DIR, "benchmark-samples.md");

const SAMPLES = [
  {
    sample: "5G核心网与MEC融合架构",
    fileName: "5G核心网与MEC融合架构_描述.txt",
    terms: [
      term("5G核心网", ["5g core network", "5g core"]),
      term("MEC", ["multi-access edge computing"]),
      term("AUSF"),
      term("PCF"),
      term("NEF"),
      term("AMF"),
      term("SMF"),
      term("SBA", ["service based architecture"]),
      term("gNodeB", ["gnb"]),
      term("eNodeB", ["enb"]),
      term("CU"),
      term("DU"),
      term("MEP"),
      term("UPF"),
      term("S/P-GW", ["spgw", "s gw", "p gw", "sgw", "pgw"]),
      term("MME"),
      term("DN", ["data network"]),
      term("MEC Function", ["mec function"]),
      term("AF"),
      term("M&O", ["m and o", "mano", "management orchestration"]),
      term("APP"),
      term("LDNS"),
    ],
  },
  {
    sample: "OODA.Boyd",
    fileName: "OODA.Boyd_描述.txt",
    terms: [
      term("观察 Observations", ["观察", "observations", "observation"]),
      term("认知处理 Orientation", ["认知处理", "orientation", "orient"]),
      term("遗传背景", ["genetic heritage", "genetic"]),
      term("文化传统", ["cultural traditions", "culture", "cultural"]),
      term("过往经验", ["previous experience", "past experience", "experience"]),
      term("新信息", ["new information", "new info"]),
      term("分析与综合", ["analysis and synthesis", "analysis synthesis"]),
      term("决策假设", ["decision hypothesis", "decision (hypothesis)", "decisionhypothesis"]),
      term("行动测试", ["action test", "action (test)", "actiontest"]),
      term("反馈闭环", ["feedback loop", "feedback"]),
    ],
  },
  {
    sample: "Robust Graph Neural Architecture Search",
    fileName: "Robust Graph Neural Architecture Search_描述.txt",
    terms: [
      term("clean graph input"),
      term("attack proxy"),
      term("perturbed graph samples", ["perturbed samples"]),
      term("robust search space"),
      term("graph structure mask"),
      term("adjacency matrix A", ["adjacency matrix", "matrix a"]),
      term("mask matrix M", ["mask matrix", "matrix m"]),
      term("message passing layer", ["message-passing layer"]),
      term("correlation coefficient"),
      term("neighbor aggregator"),
      term("combine function"),
      term("supernet training"),
      term("evolutionary search"),
      term("robustness metric ACCval + lambda R(alpha)", [
        "robustness metric",
        "accval",
        "lambda r alpha",
        "lambda r(alpha)",
        "λr(α)",
      ]),
      term("final robust GNN architecture", ["robust gnn architecture"]),
      term("validation under attacks"),
      term("Skip Connection"),
      term("Layer Aggregation"),
    ],
  },
  {
    sample: "Waterfall_vs_iterative",
    fileName: "Waterfall_vs_iterative_描述.txt",
    terms: [
      term("瀑布模型", ["waterfall model", "waterfall"]),
      term("敏捷迭代", ["agile iteration", "iterative", "agile"]),
      term("需求分析", ["requirements analysis"]),
      term("系统设计", ["system design"]),
      term("开发实现", ["development implementation", "development"]),
      term("测试验证", ["testing verification", "test verification"]),
      term("运行维护", ["operation maintenance", "maintenance"]),
      term("线性结构", ["linear structure", "linear"]),
      term("阶段封闭", ["stage gate", "stage closure"]),
      term("预测型管理", ["predictive management"]),
      term("初始规划", ["initial planning"]),
      term("规划", ["planning"]),
      term("分析与设计", ["analysis and design"]),
      term("测试", ["testing", "test"]),
      term("评估", ["evaluation", "evaluate"]),
      term("反馈", ["feedback"]),
      term("部署动作", ["deployment", "deploy"]),
    ],
  },
];

function term(label, aliases = []) {
  return { label, aliases: [label, ...aliases] };
}

function ensureReportDir() {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
}

function readSampleText(sample) {
  const filePath = path.join(DATASET_DIR, sample.fileName);
  return {
    filePath,
    text: fs.readFileSync(filePath, "utf8"),
  };
}

function normalizeText(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[α]/gu, "alpha")
    .replace(/[λ]/gu, "lambda")
    .replace(/&/gu, " and ")
    .replace(/[\u200b-\u200f\ufeff]/gu, "")
    .replace(/[\s"'`.,;:!?()[\]{}<>《》【】（）〔〕，。；：！？、/\\|+\-=_*#~^$%@]+/gu, "");
}

function decodeEntities(value) {
  return String(value || "")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&amp;/gu, "&")
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&#(\d+);/gu, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/giu, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16)));
}

function stripSvgTags(svg) {
  return decodeEntities(String(svg || "").replace(/<style[\s\S]*?<\/style>/giu, " ").replace(/<[^>]+>/gu, " "));
}

function isLikelyParsableSvg(svg) {
  const text = String(svg || "").trim();
  if (!text || !/^<svg[\s>]/iu.test(text.replace(/^<\?xml[^>]*>\s*/iu, ""))) return false;
  if (!/<\/svg>\s*$/iu.test(text)) return false;

  const withoutComments = text
    .replace(/<!--[\s\S]*?-->/gu, "")
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/gu, "")
    .replace(/<!DOCTYPE[\s\S]*?>/giu, "")
    .replace(/<\?xml[\s\S]*?\?>/giu, "");
  const tagPattern = /<\/?([A-Za-z][\w:.-]*)(?:\s[^<>]*)?>/gu;
  const stack = [];
  let sawSvg = false;

  for (const match of withoutComments.matchAll(tagPattern)) {
    const full = match[0];
    const name = match[1].toLowerCase();
    if (name === "svg") sawSvg = true;
    if (/^<\//u.test(full)) {
      const previous = stack.pop();
      if (previous !== name) return false;
    } else if (!/\/\s*>$/u.test(full)) {
      stack.push(name);
    }
  }

  return sawSvg && stack.length === 0;
}

function extractCoverageText(payload, rawBody) {
  const spec = payload?.spec || payload?.model || payload?.artifacts?.spec || payload?.artifacts?.model || {};
  return [
    rawBody,
    JSON.stringify(spec),
    stripSvgTags(payload?.svg || ""),
    JSON.stringify(payload?.scoreHints || []),
  ].join(" ");
}

function computeCoverage(sample, payload, rawBody) {
  const haystack = normalizeText(extractCoverageText(payload, rawBody));
  const missingTerms = [];
  let covered = 0;

  for (const expected of sample.terms) {
    const found = expected.aliases.some((alias) => {
      const normalized = normalizeText(alias);
      return normalized.length > 0 && haystack.includes(normalized);
    });
    if (found) {
      covered += 1;
    } else {
      missingTerms.push(expected.label);
    }
  }

  return {
    coveragePercent: sample.terms.length ? Math.round((covered / sample.terms.length) * 100) : 100,
    missingTerms,
  };
}

function getSpec(payload) {
  return payload?.spec || payload?.model || payload?.artifacts?.spec || payload?.artifacts?.model || {};
}

function countItems(value) {
  return Array.isArray(value) ? value.length : 0;
}

function collectFailureReasons({ httpStatus, rawBody, payload, svgOk, svg, nodeCount, edgeCount, requestError }) {
  const reasons = [];
  const combined = `${requestError || ""}\n${rawBody || ""}\n${JSON.stringify(payload || {})}`;

  if (requestError) reasons.push(`request failed: ${requestError}`);
  if (httpStatus !== 200) reasons.push(`HTTP ${httpStatus}`);
  if (!String(svg || "").trim()) reasons.push("svg is empty");
  if (String(svg || "").trim() && !svgOk) reasons.push("svg is not parsable");
  if (nodeCount < 5) reasons.push(`nodeCount ${nodeCount} < 5`);
  if (edgeCount < 4) reasons.push(`edgeCount ${edgeCount} < 4`);
  if (/invalid temperature/iu.test(combined)) reasons.push("invalid temperature");
  if (/unhandled\s+(exception|rejection)|uncaught/iu.test(combined)) reasons.push("unhandled exception");

  return reasons;
}

async function postSample(sample, text) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const started = Date.now();

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        sourceName: sample.fileName,
        mode: "ai-first",
        allowFallback: true,
      }),
      signal: controller.signal,
    });
    const rawBody = await response.text();
    let payload = {};
    try {
      payload = rawBody ? JSON.parse(rawBody) : {};
    } catch (error) {
      payload = { error: `Response JSON parse failed: ${error.message}` };
    }
    return {
      httpStatus: response.status,
      rawBody,
      payload,
      elapsedMs: Date.now() - started,
      requestError: "",
    };
  } catch (error) {
    const message = error?.name === "AbortError" ? `request timed out after ${REQUEST_TIMEOUT_MS}ms` : error.message;
    return {
      httpStatus: 0,
      rawBody: "",
      payload: { error: message },
      elapsedMs: Date.now() - started,
      requestError: message,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function benchmarkSample(sample) {
  const { filePath, text } = readSampleText(sample);
  const result = await postSample(sample, text);
  const spec = getSpec(result.payload);
  const svg = result.payload?.svg || "";
  const svgOk = isLikelyParsableSvg(svg);
  const nodeCount = countItems(spec.nodes);
  const edgeCount = countItems(spec.edges);
  const { coveragePercent, missingTerms } = computeCoverage(sample, result.payload, result.rawBody);
  const failureReasons = collectFailureReasons({
    httpStatus: result.httpStatus,
    rawBody: result.rawBody,
    payload: result.payload,
    svgOk,
    svg,
    nodeCount,
    edgeCount,
    requestError: result.requestError,
  });

  return {
    sample: sample.sample,
    status: failureReasons.length ? "fail" : "pass",
    source: result.payload?.source || (result.httpStatus === 0 ? "network-error" : "unknown"),
    elapsedMs: result.elapsedMs,
    svgOk,
    nodeCount,
    edgeCount,
    coveragePercent,
    missingTerms,
    error: failureReasons.join("; "),
    httpStatus: result.httpStatus,
    sourceFile: filePath,
    responseError: result.payload?.error || "",
  };
}

function escapeMarkdown(value) {
  return String(value ?? "")
    .replace(/\|/gu, "\\|")
    .replace(/\r?\n/gu, "<br>");
}

function renderMarkdown(report) {
  const rows = report.results.map((item) => {
    const missing = item.missingTerms.length ? item.missingTerms.join(", ") : "-";
    const error = item.error || "-";
    return [
      item.sample,
      item.status,
      item.source,
      item.elapsedMs,
      item.svgOk,
      item.nodeCount,
      item.edgeCount,
      `${item.coveragePercent}%`,
      missing,
      error,
    ].map(escapeMarkdown).join(" | ");
  });

  return [
    "# Benchmark Samples Report",
    "",
    `Generated at: ${report.generatedAt}`,
    `Endpoint: ${report.endpoint}`,
    `Dataset: ${report.datasetDir}`,
    "",
    `Summary: ${report.summary.passed}/${report.summary.total} passed, ${report.summary.failed} failed.`,
    "",
    "| sample | status | source | elapsedMs | svgOk | nodeCount | edgeCount | coveragePercent | missingTerms | error |",
    "| --- | --- | ---: | ---: | --- | ---: | ---: | ---: | --- | --- |",
    ...rows,
    "",
    "## Failure Criteria",
    "",
    "- HTTP status is not 200",
    "- SVG is empty",
    "- SVG is not parsable",
    "- nodeCount < 5",
    "- edgeCount < 4",
    "- Response contains invalid temperature",
    "- Response contains an unhandled exception",
    "",
  ].join("\n");
}

async function main() {
  ensureReportDir();
  const started = Date.now();
  const results = [];

  for (const sample of SAMPLES) {
    console.log(`RUN ${sample.sample}`);
    const result = await benchmarkSample(sample);
    results.push(result);
    console.log(`${result.status.toUpperCase()} ${result.sample}: ${result.error || "ok"} (${result.elapsedMs}ms)`);
  }

  const failed = results.filter((item) => item.status !== "pass").length;
  const report = {
    generatedAt: new Date().toISOString(),
    endpoint: ENDPOINT,
    datasetDir: DATASET_DIR,
    durationMs: Date.now() - started,
    summary: {
      total: results.length,
      passed: results.length - failed,
      failed,
      jsonReport: JSON_REPORT,
      markdownReport: MARKDOWN_REPORT,
    },
    results,
  };

  fs.writeFileSync(JSON_REPORT, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  fs.writeFileSync(MARKDOWN_REPORT, renderMarkdown(report), "utf8");
  console.log(`JSON ${JSON_REPORT}`);
  console.log(`MARKDOWN ${MARKDOWN_REPORT}`);
  console.log(`SUMMARY ${report.summary.passed}/${report.summary.total} passed`);

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  ensureReportDir();
  const fallbackReport = {
    generatedAt: new Date().toISOString(),
    endpoint: ENDPOINT,
    datasetDir: DATASET_DIR,
    durationMs: 0,
    summary: {
      total: SAMPLES.length,
      passed: 0,
      failed: SAMPLES.length,
      jsonReport: JSON_REPORT,
      markdownReport: MARKDOWN_REPORT,
    },
    results: SAMPLES.map((sample) => ({
      sample: sample.sample,
      status: "fail",
      source: "benchmark-error",
      elapsedMs: 0,
      svgOk: false,
      nodeCount: 0,
      edgeCount: 0,
      coveragePercent: 0,
      missingTerms: sample.terms.map((item) => item.label),
      error: error.message || String(error),
    })),
  };
  fs.writeFileSync(JSON_REPORT, `${JSON.stringify(fallbackReport, null, 2)}\n`, "utf8");
  fs.writeFileSync(MARKDOWN_REPORT, renderMarkdown(fallbackReport), "utf8");
  console.error(error);
  process.exitCode = 1;
});
