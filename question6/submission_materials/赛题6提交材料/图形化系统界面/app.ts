// @ts-nocheck
const { buildFileName, downloadDataUrl, downloadTextFile, svgToPngDataUrl } = require("./export-utils.ts");
const { buildPptxFileName, downloadEditablePptxFromSvg } = require("./ppt-export.ts");

const samples = {
  mec: `该架构图展示了5G核心网与多接入边缘计算（MEC）深度融合后的端到端网络拓扑及业务协同框架。全局控制层包含AUSF、PCF、NEF、AMF、SMF等控制面网元，并通过SBA服务化架构总线完成信令交互和策略统一调度。接入层同时支持gNodeB与eNodeB，基站侧体现CU与DU拆分，并将MEP下沉到边缘。用户面包含UPF、S/P-GW、MME与目标数据网络DN，MEC Function内部包含AF、M&O、MEP、APP、LDNS，并通过NEF与核心网能力开放对接。`,
  ooda: `该图呈现OODA战略决策与认知处理框架。流程从观察（Observations）开始，进入认知处理（Orientation）中枢，该中枢包含遗传背景、文化传统、过往经验、新信息、分析与综合五类要素。随后进入决策（假设）[Decision (hypothesis)]阶段，最终进入行动（测试）[Action (test)]阶段，并通过行动结果反馈到观察或认知处理，形成动态闭环。`,
  robust: `Robust Graph Neural Architecture Search. The method contains four stages: clean graph input and attack proxy to generate perturbed graph samples; robust search space for GNNs with graph structure mask, adjacency matrix A, mask matrix M, message passing layer, correlation coefficient, neighbor aggregator and combine function; supernet training and evolutionary search with robustness metric ACCval + lambda R(alpha); final robust GNN architecture with validation under attacks. Skip Connection and Layer Aggregation connect intermediate message-passing layers.`,
  waterfall: `本框架对比瀑布式项目管理模型与敏捷迭代项目生命周期模型。瀑布模型采用自上而下的线性结构，依次经历需求分析、系统设计、开发实现、测试验证、运行与维护，体现阶段封闭和预测型管理逻辑。敏捷模型包含初始规划，并在规划、需求、分析与设计、开发、测试、评估之间形成核心迭代圈，测试和评估结果反馈到前序阶段，并可延展到部署动作。`,
};

const typeLabels = {
  architecture: "分层架构图",
  flow: "流程结构图",
  loop: "动态闭环图",
  comparison: "对比示意图",
  research_pipeline: "科研方法流程图",
  swimlane: "泳道流程图",
  generic: "通用结构图",
};

const elements = {
  sampleSelect: document.getElementById("sampleSelect"),
  fileUploadGroup: document.getElementById("fileUploadGroup"),
  fileUploadBtn: document.getElementById("fileUploadBtn"),
  fileInput: document.getElementById("fileInput"),
  fileNameLabel: document.getElementById("fileNameLabel"),
  promptInput: document.getElementById("promptInput"),
  generateBtn: document.getElementById("generateBtn"),
  generateImageBtn: document.getElementById("generateImageBtn"),
  clearBtn: document.getElementById("clearBtn"),
  charCount: document.getElementById("charCount"),
  runStatus: document.getElementById("runStatus"),
  canvasProgress: document.getElementById("canvasProgress"),
  modelTicker: document.getElementById("modelTicker"),
  previewFrame: document.getElementById("previewFrame"),
  diagramType: document.getElementById("diagramType"),
  elapsedTime: document.getElementById("elapsedTime"),
  downloadBtn: document.getElementById("downloadBtn"),
  downloadPngBtn: document.getElementById("downloadPngBtn"),
  downloadPptBtn: document.getElementById("downloadPptBtn"),
  zoomOutBtn: document.getElementById("zoomOutBtn"),
  zoomInBtn: document.getElementById("zoomInBtn"),
  fitViewBtn: document.getElementById("fitViewBtn"),
  focusViewBtn: document.getElementById("focusViewBtn"),
  editSvgBtn: document.getElementById("editSvgBtn"),
  zoomLevel: document.getElementById("zoomLevel"),
  scoreHints: document.getElementById("scoreHints"),
  imageStatus: document.getElementById("imageStatus"),
  imagePreview: document.getElementById("imagePreview"),
  downloadImageBtn: document.getElementById("downloadImageBtn"),
  imageFocusBtn: document.getElementById("imageFocusBtn"),
  agentMessages: document.getElementById("agentMessages"),
  agentInput: document.getElementById("agentInput"),
  agentSendBtn: document.getElementById("agentSendBtn"),
  agentQuickExplain: document.getElementById("agentQuickExplain"),
  agentQuickSteps: document.getElementById("agentQuickSteps"),
  steps: Array.from(document.querySelectorAll(".pipeline-step")),
};

let currentSvg = "";
let currentName = "generated-diagram.svg";
let currentTitle = "generated-diagram";
let currentSpec = null;
let currentImageDataUrl = "";
let currentImageName = "generated-image.png";
let currentImageRequest = null;
let imageGenerationBusy = false;
let agentBusy = false;
let agentHistory = [];
let activeRenderRunId = 0;
let previewScale = 1;
let svgEditEnabled = false;
let svgDragState = null;
let modelTickerTimer = 0;
let modelTickerIndex = 0;
let activePlannerModelLabel = "AI模型";

const modelTickerSteps = [
  "正在读取输入文本",
  "正在抽取核心实体",
  "正在识别层级结构",
  "正在整理业务关系",
  "正在清洗冗余信息",
  "正在合并相近节点",
  "正在校验箭头方向",
  "正在规划 SVG 画布",
  "超时后可重试并检查模型服务",
  "正在优化标签避让",
  "正在准备可编辑输出",
];

function setGenerateImageButtonState() {
  if (!elements.generateImageBtn) return;
  const canGenerateImage = Boolean(currentImageRequest);
  elements.generateImageBtn.disabled = imageGenerationBusy || !canGenerateImage;
  elements.generateImageBtn.dataset.state = imageGenerationBusy ? "running" : "idle";
  elements.generateImageBtn.textContent = imageGenerationBusy ? "生图中" : "自动生图";
  elements.generateImageBtn.hidden = true;
}

function setImageWaitingState() {
  if (!currentImageRequest) {
    setImageStatus("待生成", "点击“生成”后会并行生成 SVG 与图片");
    setImageDownload("", "");
    setGenerateImageButtonState();
    return;
  }
  setImageStatus("待生成", "本次任务会自动并行生成图片，无需手动点击");
  setImageDownload("", "");
  setGenerateImageButtonState();
}

function loadApiSettings() {
  // Image generation config is now moved out of the input pane.
}

function saveApiSettings() {
  // kept for compatibility
}

function updateCharCount() {
  elements.charCount.textContent = `${elements.promptInput.value.length} 字`;
}

function setStatus(text, state = "ready") {
  elements.runStatus.textContent = text;
  elements.runStatus.dataset.state = state;
  elements.generateBtn.dataset.state = state;
  elements.generateBtn.disabled = state === "running";
  elements.generateBtn.textContent = state === "running" ? "生成中" : "生成";
}

function setCanvasProgress(value, state = "idle") {
  if (!elements.canvasProgress) return;
  const progress = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  elements.canvasProgress.style.setProperty("--progress-value", `${progress}%`);
  elements.canvasProgress.dataset.state = state;
  elements.canvasProgress.setAttribute("aria-valuenow", String(progress));
}

function setModelTicker(message, state = "idle") {
  if (!elements.modelTicker) return;
  elements.modelTicker.textContent = `${activePlannerModelLabel} : ${message}`;
  elements.modelTicker.dataset.state = state;
}

function stopModelTicker(message = "等待输入", state = "idle") {
  if (modelTickerTimer && typeof globalThis.clearInterval === "function") {
    globalThis.clearInterval(modelTickerTimer);
    modelTickerTimer = 0;
  }
  setModelTicker(message, state);
}

function startModelTicker(initialMessage = modelTickerSteps[0]) {
  stopModelTicker(initialMessage, "running");
  modelTickerIndex = Math.max(0, modelTickerSteps.indexOf(initialMessage));
  if (typeof globalThis.setInterval !== "function") return;
  modelTickerTimer = globalThis.setInterval(() => {
    modelTickerIndex = (modelTickerIndex + 1) % modelTickerSteps.length;
    setModelTicker(modelTickerSteps[modelTickerIndex], "running");
  }, 2300);
}

function setPreviewScale(nextScale) {
  previewScale = Math.min(1.8, Math.max(0.6, Math.round(nextScale * 10) / 10));
  elements.previewFrame.style.setProperty("--preview-scale", String(previewScale));
  elements.zoomLevel.textContent = `${Math.round(previewScale * 100)}%`;
  elements.zoomOutBtn.disabled = previewScale <= 0.6;
  elements.zoomInBtn.disabled = previewScale >= 1.8;
}

function setFocusMode(enabled) {
  document.body.classList.toggle("is-focus-mode", enabled);
  elements.focusViewBtn.dataset.active = String(enabled);
  elements.focusViewBtn.textContent = enabled ? "退出" : "沉浸";
  elements.focusViewBtn.dataset.cn = enabled ? "退出" : "沉浸";
  if (enabled) {
    setImageFocusMode(false);
  }
}

function toggleFocusMode() {
  setFocusMode(!document.body.classList.contains("is-focus-mode"));
}

function setImageFocusMode(enabled) {
  document.body.classList.toggle("is-image-focus-mode", enabled);
  elements.imageFocusBtn.dataset.active = String(enabled);
  elements.imageFocusBtn.textContent = enabled ? "退出" : "沉浸";
  elements.imageFocusBtn.dataset.cn = enabled ? "退出" : "沉浸";
  if (enabled) {
    document.body.classList.toggle("is-focus-mode", false);
    elements.focusViewBtn.dataset.active = "false";
    elements.focusViewBtn.textContent = "沉浸";
    elements.focusViewBtn.dataset.cn = "沉浸";
  }
}

function toggleImageFocusMode() {
  setImageFocusMode(!document.body.classList.contains("is-image-focus-mode"));
}

function returnToMainView() {
  setPreviewScale(1);
  setFocusMode(false);
  setImageFocusMode(false);
  if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function formatSvgNumber(value) {
  const rounded = Math.round(Number(value) * 1000) / 1000;
  return Number.isFinite(rounded) ? String(rounded).replace(/\.0+$/u, "") : "0";
}

function readSvgNumber(value, fallback = 0) {
  const parsed = Number.parseFloat(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getPreviewSvg() {
  if (!elements.previewFrame || typeof elements.previewFrame.querySelector !== "function") return null;
  return elements.previewFrame.querySelector("svg");
}

function connectorPathD(x1, y1, x2, y2) {
  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);
  if (dy < 12) {
    const bend = Math.max(42, Math.round(dx * 0.42));
    return `M ${formatSvgNumber(x1)} ${formatSvgNumber(y1)} C ${formatSvgNumber(x1 + bend)} ${formatSvgNumber(y1)} ${formatSvgNumber(x2 - bend)} ${formatSvgNumber(y2)} ${formatSvgNumber(x2)} ${formatSvgNumber(y2)}`;
  }
  const midY = Math.round((y1 + y2) / 2);
  return `M ${formatSvgNumber(x1)} ${formatSvgNumber(y1)} C ${formatSvgNumber(x1)} ${formatSvgNumber(midY)} ${formatSvgNumber(x2)} ${formatSvgNumber(midY)} ${formatSvgNumber(x2)} ${formatSvgNumber(y2)}`;
}

function findPrimaryRect(group) {
  if (!group || typeof group.querySelectorAll !== "function") return null;
  const id = group.getAttribute("id") || "";
  const rects = Array.from(group.querySelectorAll("rect"));
  return (
    rects.find((item) => item.getAttribute("id") === `${id}-shape`) ||
    rects.find((item) => readSvgNumber(item.getAttribute("width")) >= 54 && readSvgNumber(item.getAttribute("height")) >= 28) ||
    null
  );
}

function isEditableSvgNode(group) {
  if (!group || typeof group.getAttribute !== "function") return false;
  const id = group.getAttribute("id") || "";
  if (!id || /^(diagram-|quality-|generic-step-badge|canvas-|generic-|stage-)/u.test(id)) return false;
  const rect = findPrimaryRect(group);
  if (!rect) return false;
  return readSvgNumber(rect.getAttribute("width")) >= 54 && readSvgNumber(rect.getAttribute("height")) >= 28;
}

function getEditableNodes(svg) {
  if (!svg || typeof svg.querySelectorAll !== "function") return [];
  return Array.from(svg.querySelectorAll("g[id]")).filter(isEditableSvgNode);
}

function isEditableSvgEdge(edge) {
  if (!edge || typeof edge.getAttribute !== "function") return false;
  if (edge.closest && edge.closest("defs")) return false;
  const tag = String(edge.tagName || "").toLowerCase();
  if (!["path", "line", "polyline"].includes(tag)) return false;
  const markerEnd = edge.getAttribute("marker-end") || "";
  const markerStart = edge.getAttribute("marker-start") || "";
  const id = edge.getAttribute("id") || "";
  const role = edge.getAttribute("data-edge-role") || "";
  const hasLinkingMeta = edge.hasAttribute("data-from") || edge.hasAttribute("data-to");
  return Boolean(markerEnd || markerStart || hasLinkingMeta || role === "visible" || /(?:edge|arrow|link|connector|to-|feedback)/iu.test(id));
}

function getEditableEdges(svg) {
  if (!svg || typeof svg.querySelectorAll !== "function") return [];
  return Array.from(svg.querySelectorAll("path,line,polyline")).filter(isEditableSvgEdge);
}

function getEditableTexts(svg) {
  if (!svg || typeof svg.querySelectorAll !== "function") return [];
  return Array.from(svg.querySelectorAll("text")).filter((node) => !(node.closest && node.closest("defs")));
}

function markEditableNodes(svg) {
  getEditableNodes(svg).forEach((group) => {
    group.setAttribute("data-editable-node", "true");
  });
}

function markEditableEdges(svg) {
  getEditableEdges(svg).forEach((edge) => {
    edge.setAttribute("data-editable-edge", "true");
  });
}

function markEditableTexts(svg) {
  getEditableTexts(svg).forEach((node) => {
    node.setAttribute("data-editable-text", "true");
  });
}

function getNodeBounds(group) {
  const rect = findPrimaryRect(group);
  if (!rect) return null;
  return {
    id: group.getAttribute("id") || "",
    x: readSvgNumber(rect.getAttribute("x")),
    y: readSvgNumber(rect.getAttribute("y")),
    w: readSvgNumber(rect.getAttribute("width")),
    h: readSvgNumber(rect.getAttribute("height")),
  };
}

function makeNodeMap(svg) {
  return new Map(
    getEditableNodes(svg)
      .map((group) => [group.getAttribute("id"), { group, bounds: getNodeBounds(group) }])
      .filter((entry) => entry[0] && entry[1].bounds)
  );
}

function pointToBoundsDistance(point, bounds) {
  const x = Math.max(bounds.x, Math.min(point.x, bounds.x + bounds.w));
  const y = Math.max(bounds.y, Math.min(point.y, bounds.y + bounds.h));
  return Math.hypot(point.x - x, point.y - y);
}

function nearestNodeId(point, nodeMap, excludeId = "") {
  return Array.from(nodeMap.values())
    .filter((item) => item.bounds.id !== excludeId)
    .map((item) => ({
      id: item.bounds.id,
      distance: pointToBoundsDistance(point, item.bounds),
    }))
    .sort((a, b) => a.distance - b.distance)[0]?.id;
}

function parsePathEndpoints(d) {
  const numbers = String(d || "")
    .match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/giu)
    ?.map(Number)
    .filter(Number.isFinite);
  if (!numbers || numbers.length < 4) return null;
  return {
    start: { x: numbers[0], y: numbers[1] },
    end: { x: numbers[numbers.length - 2], y: numbers[numbers.length - 1] },
  };
}

function parsePointsEndpoints(points) {
  const pairs = String(points || "")
    .trim()
    .split(/\s+/u)
    .map((pair) => pair.split(",").map(Number))
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (pairs.length < 2) return null;
  const first = pairs[0];
  const last = pairs[pairs.length - 1];
  return { start: { x: first[0], y: first[1] }, end: { x: last[0], y: last[1] } };
}

function getEdgeEndpoints(edge) {
  const tag = String(edge.tagName || "").toLowerCase();
  if (tag === "line") {
    return {
      start: { x: readSvgNumber(edge.getAttribute("x1")), y: readSvgNumber(edge.getAttribute("y1")) },
      end: { x: readSvgNumber(edge.getAttribute("x2")), y: readSvgNumber(edge.getAttribute("y2")) },
    };
  }
  if (tag === "polyline") return parsePointsEndpoints(edge.getAttribute("points"));
  if (tag === "path") return parsePathEndpoints(edge.getAttribute("d"));
  return null;
}

function inferMissingEdgeMetadata(svg) {
  if (!svg || typeof svg.querySelectorAll !== "function") return;
  const nodeMap = makeNodeMap(svg);
  if (!nodeMap.size) return;
  Array.from(svg.querySelectorAll("path,line,polyline")).forEach((edge) => {
    if (edge.closest && edge.closest("defs")) return;
    if (edge.getAttribute("data-from") && edge.getAttribute("data-to")) return;
    const markerEnd = edge.getAttribute("marker-end") || "";
    const id = edge.getAttribute("id") || "";
    if (!markerEnd && !/(?:edge|arrow|to-|feedback)/iu.test(id)) return;
    const endpoints = getEdgeEndpoints(edge);
    if (!endpoints) return;
    const from = nearestNodeId(endpoints.start, nodeMap);
    const to = nearestNodeId(endpoints.end, nodeMap, from);
    if (!from || !to || from === to) return;
    edge.setAttribute("data-from", from);
    edge.setAttribute("data-to", to);
    edge.setAttribute("data-edge-role", edge.getAttribute("data-edge-role") || "visible");
  });
}

function computeConnector(boundsFrom, boundsTo) {
  const fromCenter = { x: boundsFrom.x + boundsFrom.w / 2, y: boundsFrom.y + boundsFrom.h / 2 };
  const toCenter = { x: boundsTo.x + boundsTo.w / 2, y: boundsTo.y + boundsTo.h / 2 };
  const dx = toCenter.x - fromCenter.x;
  const dy = toCenter.y - fromCenter.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx >= 0) {
      return { x1: boundsFrom.x + boundsFrom.w, y1: fromCenter.y, x2: boundsTo.x, y2: toCenter.y };
    }
    return { x1: boundsFrom.x, y1: fromCenter.y, x2: boundsTo.x + boundsTo.w, y2: toCenter.y };
  }
  if (dy >= 0) {
    return { x1: fromCenter.x, y1: boundsFrom.y + boundsFrom.h, x2: toCenter.x, y2: boundsTo.y };
  }
  return { x1: fromCenter.x, y1: boundsFrom.y, x2: toCenter.x, y2: boundsTo.y + boundsTo.h };
}

function updateEdgeGeometry(edge, points) {
  const tag = String(edge.tagName || "").toLowerCase();
  if (tag === "line") {
    edge.setAttribute("x1", formatSvgNumber(points.x1));
    edge.setAttribute("y1", formatSvgNumber(points.y1));
    edge.setAttribute("x2", formatSvgNumber(points.x2));
    edge.setAttribute("y2", formatSvgNumber(points.y2));
    return;
  }
  if (tag === "polyline") {
    edge.setAttribute(
      "points",
      `${formatSvgNumber(points.x1)},${formatSvgNumber(points.y1)} ${formatSvgNumber(points.x2)},${formatSvgNumber(points.y2)}`
    );
    return;
  }
  if (tag === "path") {
    edge.setAttribute("d", connectorPathD(points.x1, points.y1, points.x2, points.y2));
  }
}

function reconnectSvgEdges(svg) {
  if (!svg || typeof svg.querySelectorAll !== "function") return;
  const nodeMap = makeNodeMap(svg);
  Array.from(svg.querySelectorAll("[data-from][data-to]")).forEach((edge) => {
    if (edge.getAttribute("data-edge-manual") === "true") return;
    const from = nodeMap.get(edge.getAttribute("data-from"));
    const to = nodeMap.get(edge.getAttribute("data-to"));
    if (!from?.bounds || !to?.bounds) return;
    updateEdgeGeometry(edge, computeConnector(from.bounds, to.bounds));
  });
}

function translatePathData(d, dx, dy) {
  const tokens = String(d || "").match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/giu) || [];
  const out = [];
  let command = "";
  let paramIndex = 0;
  const axesByCommand = {
    M: ["x", "y"],
    L: ["x", "y"],
    T: ["x", "y"],
    H: ["x"],
    V: ["y"],
    S: ["x", "y", "x", "y"],
    Q: ["x", "y", "x", "y"],
    C: ["x", "y", "x", "y", "x", "y"],
    A: ["r", "r", "a", "f", "f", "x", "y"],
  };
  tokens.forEach((token) => {
    if (/^[a-zA-Z]$/u.test(token)) {
      command = token;
      paramIndex = 0;
      out.push(token);
      return;
    }
    const value = Number(token);
    const upper = command.toUpperCase();
    const axes = axesByCommand[upper] || [];
    const axis = axes[paramIndex % Math.max(axes.length, 1)];
    const isRelative = command && command === command.toLowerCase();
    const nextValue = isRelative ? value : axis === "x" ? value + dx : axis === "y" ? value + dy : value;
    out.push(formatSvgNumber(nextValue));
    paramIndex += 1;
  });
  return out.join(" ");
}

function translatePoints(points, dx, dy) {
  return String(points || "")
    .trim()
    .split(/\s+/u)
    .map((pair) => {
      const [x, y] = pair.split(",").map(Number);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return pair;
      return `${formatSvgNumber(x + dx)},${formatSvgNumber(y + dy)}`;
    })
    .join(" ");
}

function shiftSvgAttr(node, attr, delta) {
  if (node.hasAttribute && node.hasAttribute(attr)) {
    node.setAttribute(attr, formatSvgNumber(readSvgNumber(node.getAttribute(attr)) + delta));
  }
}

function moveSvgNode(group, dx, dy) {
  if (!group || (!dx && !dy) || typeof group.querySelectorAll !== "function") return;
  const nodes = [group, ...Array.from(group.querySelectorAll("*"))];
  nodes.forEach((node) => {
    shiftSvgAttr(node, "x", dx);
    shiftSvgAttr(node, "cx", dx);
    shiftSvgAttr(node, "x1", dx);
    shiftSvgAttr(node, "x2", dx);
    shiftSvgAttr(node, "y", dy);
    shiftSvgAttr(node, "cy", dy);
    shiftSvgAttr(node, "y1", dy);
    shiftSvgAttr(node, "y2", dy);
    if (node.hasAttribute && node.hasAttribute("points")) {
      node.setAttribute("points", translatePoints(node.getAttribute("points"), dx, dy));
    }
    if (node.hasAttribute && node.hasAttribute("d")) {
      node.setAttribute("d", translatePathData(node.getAttribute("d"), dx, dy));
    }
  });
}

function svgPointFromEvent(svg, event) {
  const clientX = Number(event.clientX || 0);
  const clientY = Number(event.clientY || 0);
  if (svg && typeof svg.createSVGPoint === "function" && typeof svg.getScreenCTM === "function") {
    const matrix = svg.getScreenCTM();
    if (matrix && typeof matrix.inverse === "function") {
      const point = svg.createSVGPoint();
      point.x = clientX;
      point.y = clientY;
      return point.matrixTransform(matrix.inverse());
    }
  }
  const rect = typeof svg.getBoundingClientRect === "function" ? svg.getBoundingClientRect() : { left: 0, top: 0, width: 1, height: 1 };
  const viewBox = String(svg.getAttribute("viewBox") || "0 0 1024 768").split(/\s+/u).map(Number);
  const [vx, vy, vw, vh] = viewBox.length === 4 && viewBox.every(Number.isFinite) ? viewBox : [0, 0, 1024, 768];
  return {
    x: vx + ((clientX - rect.left) / Math.max(rect.width, 1)) * vw,
    y: vy + ((clientY - rect.top) / Math.max(rect.height, 1)) * vh,
  };
}

function findEditableGroupFromTarget(target) {
  const svg = getPreviewSvg();
  if (!target || !svg || typeof target.closest !== "function") return null;
  let group = target.closest("g[id]");
  while (group && group !== svg) {
    if (isEditableSvgNode(group)) return group;
    group = group.parentElement && typeof group.parentElement.closest === "function" ? group.parentElement.closest("g[id]") : null;
  }
  return null;
}

function findEditableEdgeFromTarget(target) {
  const svg = getPreviewSvg();
  if (!target || !svg || typeof target.closest !== "function") return null;
  const edge = target.closest("path,line,polyline");
  if (!edge || edge === svg) return null;
  return isEditableSvgEdge(edge) ? edge : null;
}

function findEditableTextFromTarget(target) {
  const svg = getPreviewSvg();
  if (!target || !svg || typeof target.closest !== "function") return null;
  const text = target.closest("text");
  if (!text || text === svg) return null;
  if (text.closest && text.closest("defs")) return null;
  return text;
}

function getEditableTextContent(textNode) {
  if (!textNode) return "";
  const text = String(textNode.textContent || "").trim();
  if (text) return text;
  if (typeof textNode.querySelectorAll !== "function") return "";
  return Array.from(textNode.querySelectorAll("tspan"))
    .map((item) => String(item.textContent || "").trim())
    .filter(Boolean)
    .join("\n");
}

function setEditableTextContent(textNode, value) {
  if (!textNode) return;
  const content = String(value ?? "").replace(/\r\n/gu, "\n");
  const spans = typeof textNode.querySelectorAll === "function" ? Array.from(textNode.querySelectorAll("tspan")) : [];
  if (!spans.length) {
    textNode.textContent = content;
    return;
  }
  const lines = content.split("\n");
  spans.forEach((span, index) => {
    span.textContent = lines[index] ?? (index === 0 ? lines.join(" ") : "");
  });
}

function moveSvgEdge(edge, dx, dy) {
  if (!edge || (!dx && !dy)) return;
  const tag = String(edge.tagName || "").toLowerCase();
  if (tag === "line") {
    shiftSvgAttr(edge, "x1", dx);
    shiftSvgAttr(edge, "y1", dy);
    shiftSvgAttr(edge, "x2", dx);
    shiftSvgAttr(edge, "y2", dy);
  } else if (tag === "polyline" && edge.hasAttribute("points")) {
    edge.setAttribute("points", translatePoints(edge.getAttribute("points"), dx, dy));
  } else if (tag === "path" && edge.hasAttribute("d")) {
    edge.setAttribute("d", translatePathData(edge.getAttribute("d"), dx, dy));
  }
}

function clearSvgSelection() {
  const svg = getPreviewSvg();
  if (!svg || typeof svg.querySelectorAll !== "function") return;
  Array.from(svg.querySelectorAll("[data-svg-selected='true']")).forEach((node) => {
    node.removeAttribute("data-svg-selected");
  });
}

function syncCurrentSvgFromDom() {
  const svg = getPreviewSvg();
  if (!svg) return;
  currentSvg =
    typeof XMLSerializer !== "undefined"
      ? new XMLSerializer().serializeToString(svg)
      : svg.outerHTML || elements.previewFrame.innerHTML || currentSvg;
}

function prepareEditableSvg() {
  const svg = getPreviewSvg();
  if (!svg) return;
  markEditableNodes(svg);
  markEditableEdges(svg);
  markEditableTexts(svg);
  inferMissingEdgeMetadata(svg);
  reconnectSvgEdges(svg);
  syncCurrentSvgFromDom();
}

function setSvgEditMode(enabled) {
  const next = Boolean(enabled && currentSvg && !elements.editSvgBtn.disabled);
  svgEditEnabled = next;
  document.body.classList.toggle("is-svg-edit-mode", next);
  elements.previewFrame.classList.toggle("is-editing", next);
  elements.editSvgBtn.dataset.active = String(next);
  elements.editSvgBtn.textContent = next ? "Editing" : "Edit";
  elements.editSvgBtn.dataset.cn = next ? "编辑中" : "编辑";
  if (next) {
    setImageFocusMode(false);
    prepareEditableSvg();
  } else {
    syncCurrentSvgFromDom();
    svgDragState = null;
    clearSvgSelection();
  }
}

function toggleSvgEditMode() {
  setSvgEditMode(!svgEditEnabled);
}

function handleSvgPointerDown(event) {
  if (!svgEditEnabled || (event.button !== undefined && event.button !== 0)) return;
  const svg = getPreviewSvg();
  const edge = findEditableEdgeFromTarget(event.target);
  const group = findEditableGroupFromTarget(event.target);
  if (!svg || (!group && !edge)) return;
  if (typeof event.preventDefault === "function") event.preventDefault();
  clearSvgSelection();
  const target = edge || group;
  target.setAttribute("data-svg-selected", "true");
  const point = svgPointFromEvent(svg, event);
  svgDragState = {
    svg,
    mode: edge ? "edge" : "node",
    target,
    last: point,
    moved: false,
  };
  if (target.setPointerCapture && event.pointerId !== undefined) {
    try {
      target.setPointerCapture(event.pointerId);
    } catch (_error) {
      // Some browsers do not allow capture on SVG groups.
    }
  }
}

function handleSvgPointerMove(event) {
  if (!svgEditEnabled || !svgDragState) return;
  const point = svgPointFromEvent(svgDragState.svg, event);
  const dx = point.x - svgDragState.last.x;
  const dy = point.y - svgDragState.last.y;
  if (Math.abs(dx) + Math.abs(dy) < 0.2) return;
  if (typeof event.preventDefault === "function") event.preventDefault();
  if (svgDragState.mode === "edge") {
    moveSvgEdge(svgDragState.target, dx, dy);
    svgDragState.target.setAttribute("data-edge-manual", "true");
    svgDragState.target.removeAttribute("data-from");
    svgDragState.target.removeAttribute("data-to");
  } else {
    moveSvgNode(svgDragState.target, dx, dy);
    reconnectSvgEdges(svgDragState.svg);
  }
  syncCurrentSvgFromDom();
  svgDragState.last = point;
  svgDragState.moved = true;
}

function handleSvgPointerUp() {
  if (!svgDragState) return;
  if (svgDragState.moved) {
    if (svgDragState.mode !== "edge") {
      reconnectSvgEdges(svgDragState.svg);
    }
    syncCurrentSvgFromDom();
    setStatus("Edited", "done");
  }
  svgDragState = null;
}

function handleSvgDoubleClick(event) {
  if (!svgEditEnabled) return;
  const textNode = findEditableTextFromTarget(event.target);
  if (!textNode || typeof window === "undefined" || typeof window.prompt !== "function") return;
  if (typeof event.preventDefault === "function") event.preventDefault();
  clearSvgSelection();
  textNode.setAttribute("data-svg-selected", "true");

  const currentText = getEditableTextContent(textNode);
  const currentFontSize = readSvgNumber(textNode.getAttribute("font-size"), 14);
  const currentFontFamily = String(textNode.getAttribute("font-family") || "");
  const nextText = window.prompt("Edit text", currentText);
  if (nextText === null) {
    textNode.removeAttribute("data-svg-selected");
    return;
  }
  setEditableTextContent(textNode, nextText);

  const nextFontSizeText = window.prompt("Font size (px)", String(Math.max(1, Math.round(currentFontSize))));
  if (nextFontSizeText !== null) {
    const nextFontSize = Number.parseFloat(String(nextFontSizeText));
    if (Number.isFinite(nextFontSize) && nextFontSize > 0) {
      textNode.setAttribute("font-size", formatSvgNumber(nextFontSize));
    }
  }

  const nextFontFamily = window.prompt("Font family", currentFontFamily);
  if (nextFontFamily !== null && String(nextFontFamily).trim()) {
    textNode.setAttribute("font-family", String(nextFontFamily).trim());
  }

  syncCurrentSvgFromDom();
  setStatus("Edited", "done");
}

function initInkBackground() {
  const canvas = document.getElementById("inkCanvas");
  if (!canvas || typeof canvas.getContext !== "function") return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const getHostSize = () => {
    const host = canvas.parentElement || canvas;
    const width = Math.max(1, Math.floor(host.clientWidth || canvas.clientWidth || 960));
    const height = Math.max(1, Math.floor(host.clientHeight || canvas.clientHeight || 520));
    return { width, height };
  };

  const resizeInk = () => {
    const { width, height } = getHostSize();
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { width, height };
  };

  const layers = [
    { x: 0.22, y: 0.44, rx: 0.32, ry: 0.38, color: "rgba(111,126,122,0.42)", speed: 0.2 },
    { x: 0.54, y: 0.4, rx: 0.36, ry: 0.28, color: "rgba(92,87,78,0.28)", speed: 0.14 },
    { x: 0.78, y: 0.58, rx: 0.3, ry: 0.34, color: "rgba(117,75,49,0.18)", speed: 0.17 },
    { x: 0.42, y: 0.7, rx: 0.44, ry: 0.18, color: "rgba(224,223,215,0.36)", speed: 0.1 },
  ];

  const drawVein = (width, height, time, offset) => {
    ctx.beginPath();
    for (let i = 0; i <= 96; i += 1) {
      const p = i / 96;
      const x = width * p;
      const y =
        height *
        (0.52 +
          Math.sin(p * 9 + time * 0.22 + offset) * 0.075 +
          Math.sin(p * 25 + offset) * 0.025);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  let size = resizeInk();
  const started = performance.now();
  let animationFrameId = 0;

  const drawFrame = () => {
    const time = (performance.now() - started) / 1000;
    const { width, height } = size;
    canvas.dataset.animated = "true";

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#d6d2c8";
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.filter = "blur(34px)";
    layers.forEach((layer, index) => {
      const driftX = Math.sin(time * layer.speed + index * 1.7) * width * 0.055;
      const driftY = Math.cos(time * layer.speed * 0.82 + index) * height * 0.05;
      ctx.beginPath();
      ctx.ellipse(
        width * layer.x + driftX,
        height * layer.y + driftY,
        width * layer.rx,
        height * layer.ry,
        Math.sin(time * 0.06 + index) * 0.26,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = layer.color;
      ctx.fill();
    });
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(42,41,39,0.28)";
    drawVein(width, height, time, 0);
    ctx.globalAlpha = 0.12;
    drawVein(width, height * 0.88, time, 2.4);
    drawVein(width, height * 1.08, time, 4.9);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = "rgba(42,41,39,0.5)";
    for (let y = 0; y < height; y += 7) {
      ctx.fillRect(0, y, width, 1);
    }
    ctx.restore();
  };

  drawFrame();

  if (typeof window === "undefined") return;
  const animate = () => {
    drawFrame();
    animationFrameId = window.requestAnimationFrame(animate);
  };
  animationFrameId = window.requestAnimationFrame(animate);

  const handleResize = () => {
    size = resizeInk();
    drawFrame();
  };
  window.addEventListener("resize", handleResize);
  window.addEventListener(
    "pagehide",
    () => {
      window.cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", handleResize);
    },
    { once: true }
  );
}

function setPipeline(activeIndex) {
  elements.steps.forEach((step, index) => {
    step.classList.toggle("is-done", index < activeIndex);
    step.classList.toggle("is-active", index === activeIndex);
  });
}

function setHints(hints) {
  elements.scoreHints.innerHTML = hints.map((hint) => `<span>${escapeHtml(hint)}</span>`).join("");
}

function setAgentEnabled(enabled) {
  const locked = !enabled || agentBusy;
  if (elements.agentInput) elements.agentInput.disabled = locked;
  if (elements.agentSendBtn) {
    elements.agentSendBtn.disabled = locked;
    elements.agentSendBtn.dataset.state = agentBusy ? "running" : "idle";
    elements.agentSendBtn.textContent = agentBusy ? "发送中" : "发送";
  }
  if (elements.agentQuickExplain) elements.agentQuickExplain.disabled = locked;
  if (elements.agentQuickSteps) elements.agentQuickSteps.disabled = locked;
}

function appendAgentMessage(role, text) {
  if (!elements.agentMessages) return;
  const className = role === "user" ? "is-user" : "is-assistant";
  elements.agentMessages.innerHTML += `<div class="agent-message ${className}">${escapeHtml(text)}</div>`;
  if ("scrollTop" in elements.agentMessages) {
    elements.agentMessages.scrollTop = elements.agentMessages.scrollHeight || 0;
  }
}

function resetAgentState() {
  agentBusy = false;
  agentHistory = [];
  setAgentEnabled(false);
}

function setImageStatus(status, body) {
  elements.imageStatus.textContent = status;
  if (body !== undefined) {
    elements.imagePreview.innerHTML = body;
  }
}

function setExportButtons(enabled) {
  elements.downloadBtn.disabled = !enabled;
  elements.downloadPngBtn.disabled = !enabled;
  elements.downloadPptBtn.disabled = !enabled;
  elements.editSvgBtn.disabled = !enabled;
  document.body.classList.toggle("has-generated", Boolean(enabled));
  setAgentEnabled(Boolean(enabled));
  if (!enabled) {
    setSvgEditMode(false);
  }
}

function setImageDownload(dataUrl, fileName) {
  currentImageDataUrl = dataUrl || "";
  currentImageName = fileName || "generated-image.png";
  elements.downloadImageBtn.disabled = !currentImageDataUrl;
}

function resetGeneratedState(message = "输入已更新，点击生成") {
  activeRenderRunId += 1;
  activePlannerModelLabel = "AI模型";
  currentSvg = "";
  currentTitle = "generated-diagram";
  currentName = "generated-diagram.svg";
  currentSpec = null;
  currentImageRequest = null;
  imageGenerationBusy = false;
  resetAgentState();
  setExportButtons(false);
  elements.previewFrame.innerHTML = `<div class="empty-state">${escapeHtml(message)}</div>`;
  elements.previewFrame.classList.toggle("has-diagram", false);
  elements.diagramType.textContent = "-";
  elements.elapsedTime.textContent = "-";
  elements.scoreHints.innerHTML = "";
  setImageWaitingState();
  setImageFocusMode(false);
  setPreviewScale(1);
  setPipeline(0);
  setCanvasProgress(0, "idle");
  stopModelTicker("等待生成", "idle");
}

function markInputChanged() {
  updateCharCount();
  if (elements.promptInput.value.trim()) {
    resetGeneratedState("输入已更新，点击生成");
    setStatus("待生成", "ready");
  } else {
    resetGeneratedState("等待输入描述");
    setStatus("待输入", "ready");
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizeErrorMessage(value) {
  return String(value || "")
    .replace(/sk-[A-Za-z0-9_-]{8,}/gu, "sk-***")
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+/giu, "Bearer ***")
    .replace(/(api[_-]?key|token|authorization)(\s*[:=]\s*)[^\s,;，。]+/giu, "$1$2***")
    .trim();
}

function renderCanvasError(summary, details = "", action = "请重试，或检查模型服务配置后再次生成。") {
  const safeSummary = sanitizeErrorMessage(summary || "处理失败");
  const safeDetails = sanitizeErrorMessage(details);
  elements.previewFrame.innerHTML = [
    `<div class="empty-state error-state">`,
    `<strong>${escapeHtml(safeSummary)}</strong>`,
    `<span>${escapeHtml(action)}</span>`,
    safeDetails
      ? `<details class="error-details"><summary>错误详情</summary><pre>${escapeHtml(safeDetails)}</pre></details>`
      : "",
    `</div>`,
  ].join("");
}

function safeFileName(name) {
  return buildFileName(name, "svg");
}

function buildAutoImageRequest(text, overrides = {}) {
  const source = String(text || "").trim();
  const firstLine = source
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .find(Boolean);
  const fallbackTitle = (firstLine || "generated-diagram").replace(/[\\/:*?"<>|]/gu, "").slice(0, 32) || "generated-diagram";
  return {
    title: fallbackTitle,
    type: "generic",
    text: source,
    hints: [],
    ...overrides,
  };
}

async function requestGeneratedImage(imageRequest) {
  const response = await fetch("/api/generate-image", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      ...imageRequest,
      sourceName: currentName || "manual-input",
    }),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Image generation failed");
  }
  if (!payload.dataUrl) {
    throw new Error("Image API returned no image data");
  }
  return payload;
}

async function generateImageForRequest(imageRequest, runId = activeRenderRunId) {
  if (!imageRequest) return { ok: false, skipped: true };
  imageGenerationBusy = true;
  setGenerateImageButtonState();
  saveApiSettings();
  setImageStatus("生成中", "正在并行调用 gpt-image-2...");
  try {
    const image = await requestGeneratedImage(imageRequest);
    if (runId !== activeRenderRunId) return { ok: false, stale: true };
    const alt = escapeHtml(`${imageRequest.title} AI生图结果`);
    setImageStatus("已生成", `<img src="${image.dataUrl}" alt="${alt}" />`);
    setImageDownload(image.dataUrl, buildFileName(`${imageRequest.title}-AI生图结果`, "png"));
    return { ok: true, image };
  } catch (error) {
    if (runId !== activeRenderRunId) return { ok: false, stale: true };
    setImageStatus(
      "生图失败",
      `<span>SVG 已可用，image-2 可稍后重试。</span><details class="error-details"><summary>错误详情</summary><pre>${escapeHtml(sanitizeErrorMessage(error.message))}</pre></details>`
    );
    setImageDownload("", "");
    return { ok: false, error };
  } finally {
    if (runId === activeRenderRunId) {
      imageGenerationBusy = false;
      setGenerateImageButtonState();
    }
  }
}

function setFileNameLabel(name = "") {
  if (!elements.fileNameLabel) return;
  elements.fileNameLabel.textContent = name ? `已选择 ${name}` : "未选择文件";
}

function isManualInputMode() {
  return !String(elements.sampleSelect?.value || "").trim();
}

function syncFileUploadAvailability() {
  const manual = isManualInputMode();
  if (elements.fileUploadGroup) {
    elements.fileUploadGroup.hidden = !manual;
    elements.fileUploadGroup.classList.toggle("is-hidden", !manual);
  }
  if (elements.fileInput) elements.fileInput.disabled = !manual;
  if (elements.fileUploadBtn) elements.fileUploadBtn.disabled = !manual;
  if (!manual) {
    if (elements.fileInput) elements.fileInput.value = "";
    setFileNameLabel("");
  }
}

async function generateImageManually() {
  if (imageGenerationBusy || !currentImageRequest) return;
  await generateImageForRequest(currentImageRequest);
}

async function requestAiDiagram(text) {
  const response = await fetch("/api/generate-diagram", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text,
      sourceName: currentName || "manual-input",
      mode: "ai-first",
      // Allow local fallback when Kimi API key is not configured, so UI stays usable.
      allowFallback: true,
    }),
  });
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.error || "AI diagram generation failed");
    error.payload = payload;
    throw error;
  }
  return payload;
}

async function requestDiagramAgent(question) {
  const response = await fetch("/api/diagram-agent", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text: elements.promptInput.value.trim(),
      question,
      allowDiagramUpdate: false,
      currentSvg,
      currentSpec,
      history: agentHistory.slice(-8),
      sourceName: currentName || "agent-input",
    }),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Diagram agent failed");
  }
  return payload;
}

async function sendAgentQuestion(questionOverride = "") {
  if (!currentSvg) {
    setAgentEnabled(false);
    return;
  }
  const question = String(questionOverride || elements.agentInput?.value || "").trim();
  if (!question || agentBusy) return;
  if (elements.agentInput) elements.agentInput.value = "";
  appendAgentMessage("user", question);
  agentHistory.push({ role: "user", content: question });
  agentBusy = true;
  setAgentEnabled(true);
  try {
    const result = await requestDiagramAgent(question);
    const answer = String(result.answer || "我已经读完材料，可以继续帮你梳理论文思路。").trim();
    appendAgentMessage("assistant", answer);
    agentHistory.push({ role: "assistant", content: answer });
    agentHistory = agentHistory.slice(-10);
  } catch (error) {
    const message = `论文理解暂时失败：${error.message || String(error)}`;
    appendAgentMessage("assistant", message);
    agentHistory.push({ role: "assistant", content: message });
  } finally {
    agentBusy = false;
    setAgentEnabled(Boolean(currentSvg));
  }
}

async function renderDiagram() {
  const text = elements.promptInput.value.trim();
  if (!text) {
    resetGeneratedState("请输入描述文字");
    setStatus("请输入描述", "error");
    setCanvasProgress(0, "error");
    stopModelTicker("等待有效输入", "error");
    elements.previewFrame.innerHTML = '<div class="empty-state">请输入描述文字</div>';
    return;
  }

  const started = performance.now();
  const runId = activeRenderRunId + 1;
  activeRenderRunId = runId;
  setSvgEditMode(false);
  activePlannerModelLabel = "模型自动选择";
  setStatus("文档理解中", "running");
  setPipeline(0);
  setCanvasProgress(10, "running");
  startModelTicker("正在读取输入文本");
  const draftImageRequest = buildAutoImageRequest(text);
  currentImageRequest = draftImageRequest;
  setImageDownload("", "");
  const imageTask = generateImageForRequest(draftImageRequest, runId);
  try {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (runId !== activeRenderRunId) return;
    setPipeline(1);
    setStatus("模型自动选择中", "running");
    setCanvasProgress(42, "running");
    setModelTicker("正在抽取核心实体", "running");
    const result = await requestAiDiagram(text);
    if (runId !== activeRenderRunId) return;
    setPipeline(2);
    setCanvasProgress(78, "running");
    const ai = result.ai || result.artifacts?.ai || {};
    const activeModelLabel = ai.modelLabel || (ai.failoverUsed ? "备用模型" : "Kimi K2.6");
    activePlannerModelLabel = activeModelLabel;
    setModelTicker("正在渲染 SVG 画布", "running");
    currentSvg = result.svg;
    currentTitle = result.model.title;
    currentName = safeFileName(result.model.title);
    currentSpec = result.spec || result.artifacts?.spec || null;
    currentImageRequest = buildAutoImageRequest(text, {
      title: result.model.title,
      type: result.model.type,
      hints: result.scoreHints,
    });
    elements.previewFrame.innerHTML = currentSvg;
    elements.previewFrame.classList.toggle("has-diagram", true);
    setPreviewScale(1);
    prepareEditableSvg();
    elements.diagramType.textContent = typeLabels[result.model.type] || result.model.type;
    elements.elapsedTime.textContent = `${Math.max(1, Math.round(result.elapsedMs || performance.now() - started))} ms`;
    setExportButtons(true);
    const sourceHint =
      result.source === "ai"
        ? ai.failoverUsed
          ? `Kimi模型调用失败，已自动切换 ${activeModelLabel} · 文档分析 + 结构规划`
          : `${activeModelLabel} Agent · 文档分析 + 结构规划`
        : `非 AI 输出：${result.fallbackReason || "未知"}`;
    setHints([sourceHint, ...(result.scoreHints || [])]);
    setPipeline(3);
    setCanvasProgress(100, "done");
    stopModelTicker(ai.failoverUsed ? `调用失败，已自动切换最优模型（${activeModelLabel}）` : "结构规划完成", "done");
    setStatus(result.source === "ai" ? `${activeModelLabel} 规划完成` : "非 AI 输出", "done");
    imageTask.then((imageResult) => {
      if (runId !== activeRenderRunId) return;
      if (imageResult?.ok && currentImageDataUrl) {
        currentImageName = buildFileName(`${currentImageRequest.title}-AI生图结果`, "png");
      }
    });
  } catch (error) {
    if (runId !== activeRenderRunId) return;
    activePlannerModelLabel = "模型服务";
    currentSvg = "";
    currentSpec = null;
    setExportButtons(false);
    setPipeline(1);
    setStatus("模型调用失败", "error");
    setCanvasProgress(100, "error");
    stopModelTicker("Kimi 调用失败，等待重试", "error");
    elements.previewFrame.classList.toggle("has-diagram", false);
    const attempts = Array.isArray(error.payload?.attempts) ? error.payload.attempts : [];
    const attemptSummary = attempts
      .slice(0, 5)
      .map((item) => `${item.modelLabel || item.model}: ${item.error}`)
      .join("\n");
    const errorText = attemptSummary ? `${error.message}\n\n${attemptSummary}` : error.message;
    renderCanvasError("模型调用失败，未能生成 SVG。", errorText);
    elements.diagramType.textContent = "-";
    elements.elapsedTime.textContent = `${Math.max(1, Math.round(performance.now() - started))} ms`;
    setHints(["Kimi 请求失败", "请确认网络、API Key 与模型服务可用性"]);
    if (!imageGenerationBusy && !currentImageDataUrl) {
      setImageStatus("生图未完成", "SVG 生成失败，可重试后再次并行生成");
      setImageDownload("", "");
      setGenerateImageButtonState();
    }
  }
}

async function handleFileUpload(event) {
  const [file] = event.target.files;
  if (!file) return;
  setFileNameLabel(file.name);
  setStatus("文件解析中", "running");
  try {
    const formData = new FormData();
    formData.append("file", file);
    const response = await fetch("/api/extract-text", {
      method: "POST",
      body: formData,
    });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || "文件解析失败");
    }
    elements.promptInput.value = payload.text || "";
    elements.sampleSelect.value = "";
    syncFileUploadAvailability();
    currentName = safeFileName(file.name.replace(/_描述\.(txt|pdf|docx)$/u, ""));
    markInputChanged();
    setStatus(`已读取 ${String(payload.kind || "").toUpperCase()} · ${payload.charCount || elements.promptInput.value.length} 字`, "done");
  } catch (error) {
    elements.fileInput.value = "";
    setFileNameLabel("");
    setStatus("文件解析失败", "error");
    renderCanvasError("文件解析失败。", error.message, "请确认文件格式为 TXT、DOCX 或 PDF 后重试。");
  }
}

function downloadSvg() {
  if (!currentSvg) return;
  downloadTextFile(currentSvg, currentName, "image/svg+xml;charset=utf-8");
}

async function downloadPng() {
  if (!currentSvg) return;
  setStatus("PNG 导出中", "running");
  try {
    const dataUrl = await svgToPngDataUrl(currentSvg, { scale: 2 });
    downloadDataUrl(dataUrl, buildFileName(currentTitle, "png"));
    setStatus("已完成", "done");
  } catch (error) {
    setStatus("PNG 导出失败", "error");
    setImageStatus("PNG 导出失败", `<details class="error-details"><summary>错误详情</summary><pre>${escapeHtml(sanitizeErrorMessage(error.message))}</pre></details>`);
  }
}

async function downloadPpt() {
  if (!currentSvg) return;
  syncCurrentSvgFromDom();
  setStatus("PPTX 导出中", "running");
  try {
    await downloadEditablePptxFromSvg(currentSvg, {
      title: currentTitle,
      fileName: buildPptxFileName(currentTitle),
      notes: "Generated from the latest edited SVG canvas state.",
    });
    setStatus("已完成", "done");
  } catch (error) {
    setStatus("PPTX 导出失败", "error");
    setImageStatus("PPTX 导出失败", `<details class="error-details"><summary>错误详情</summary><pre>${escapeHtml(sanitizeErrorMessage(error.message))}</pre></details>`);
  }
}

function downloadImage() {
  if (!currentImageDataUrl) return;
  downloadDataUrl(currentImageDataUrl, currentImageName);
}

elements.sampleSelect.addEventListener("change", () => {
  const key = elements.sampleSelect.value;
  elements.promptInput.value = samples[key] || "";
  syncFileUploadAvailability();
  markInputChanged();
});

elements.fileInput.addEventListener("change", handleFileUpload);
if (elements.fileUploadBtn) {
  elements.fileUploadBtn.addEventListener("click", () => {
    if (!isManualInputMode() || elements.fileInput.disabled) return;
    if (typeof elements.fileInput.showPicker === "function") {
      elements.fileInput.showPicker();
      return;
    }
    elements.fileInput.click();
  });
}
elements.promptInput.addEventListener("input", () => {
  elements.sampleSelect.value = "";
  syncFileUploadAvailability();
  markInputChanged();
});
elements.generateBtn.addEventListener("click", renderDiagram);
if (elements.generateImageBtn) {
  elements.generateImageBtn.addEventListener("click", generateImageManually);
}
if (elements.agentSendBtn) {
  elements.agentSendBtn.addEventListener("click", () => sendAgentQuestion());
}
if (elements.agentQuickExplain) {
  elements.agentQuickExplain.addEventListener("click", () => sendAgentQuestion("请用通俗语言讲清楚这篇论文或材料的核心问题、方法主线和结论。"));
}
if (elements.agentQuickSteps) {
  elements.agentQuickSteps.addEventListener("click", () => sendAgentQuestion("请按步骤梳理：第一步从哪里开始，方法链路如何推进，实验流程怎样验证。"));
}
elements.downloadBtn.addEventListener("click", downloadSvg);
elements.downloadPngBtn.addEventListener("click", downloadPng);
elements.downloadPptBtn.addEventListener("click", downloadPpt);
elements.downloadImageBtn.addEventListener("click", downloadImage);
elements.imageFocusBtn.addEventListener("click", toggleImageFocusMode);
elements.zoomOutBtn.addEventListener("click", () => setPreviewScale(previewScale - 0.1));
elements.zoomInBtn.addEventListener("click", () => setPreviewScale(previewScale + 0.1));
elements.fitViewBtn.addEventListener("click", returnToMainView);
elements.focusViewBtn.addEventListener("click", toggleFocusMode);
elements.editSvgBtn.addEventListener("click", toggleSvgEditMode);
elements.previewFrame.addEventListener("pointerdown", handleSvgPointerDown);
elements.previewFrame.addEventListener("pointermove", handleSvgPointerMove);
elements.previewFrame.addEventListener("pointerup", handleSvgPointerUp);
elements.previewFrame.addEventListener("pointercancel", handleSvgPointerUp);
elements.previewFrame.addEventListener("pointerleave", handleSvgPointerUp);
elements.previewFrame.addEventListener("dblclick", handleSvgDoubleClick);
elements.clearBtn.addEventListener("click", () => {
  activeRenderRunId += 1;
  activePlannerModelLabel = "AI模型";
  elements.promptInput.value = "";
  elements.sampleSelect.value = "";
  elements.fileInput.value = "";
  setFileNameLabel("");
  syncFileUploadAvailability();
  elements.previewFrame.innerHTML = '<div class="empty-state">等待生成</div>';
  elements.previewFrame.classList.toggle("has-diagram", false);
  elements.diagramType.textContent = "-";
  elements.elapsedTime.textContent = "-";
  setExportButtons(false);
  elements.scoreHints.innerHTML = "";
  currentImageRequest = null;
  imageGenerationBusy = false;
  resetAgentState();
  setImageWaitingState();
  setImageFocusMode(false);
  currentSvg = "";
  currentTitle = "generated-diagram";
  currentSpec = null;
  setPreviewScale(1);
  updateCharCount();
  setPipeline(0);
  setCanvasProgress(0, "idle");
  stopModelTicker("等待输入", "idle");
  setStatus("待输入");
});

elements.promptInput.value = samples.mec;
elements.sampleSelect.value = "mec";
syncFileUploadAvailability();
setFileNameLabel("");
loadApiSettings();
updateCharCount();
setPreviewScale(1);
setExportButtons(false);
setAgentEnabled(false);
setGenerateImageButtonState();
setCanvasProgress(0, "idle");
stopModelTicker("等待生成", "idle");
setStatus("待生成");
setImageWaitingState();
initInkBackground();
