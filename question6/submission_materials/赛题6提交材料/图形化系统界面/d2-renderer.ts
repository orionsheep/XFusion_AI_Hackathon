// @ts-nocheck
function d2String(value) {
  return JSON.stringify(String(value || "").replace(/\r?\n/g, " ").trim());
}

function safeId(value) {
  const raw = String(value || "node")
    .replace(/&/g, "and")
    .replace(/[^A-Za-z0-9_\u3400-\u9FFF]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return /^[0-9]/.test(raw) ? `n_${raw}` : raw || "node";
}

function line(text) {
  return text;
}

function node(id, label, options = {}) {
  const lines = [`${id}: ${d2String(label)}`];
  if (options.shape) lines.push(`${id}.shape: ${options.shape}`);
  if (options.style) {
    for (const [key, value] of Object.entries(options.style)) {
      lines.push(`${id}.style.${key}: ${value}`);
    }
  }
  return lines.join("\n");
}

function connection(from, to, label, options = {}) {
  const attrs = [];
  if (label) attrs.push(d2String(label));
  let edge = `${from} -> ${to}`;
  if (attrs.length) edge += `: ${attrs.join(" ")}`;
  if (options.style) {
    const id = `${from}_to_${to}_${Math.random().toString(36).slice(2, 7)}`;
    const extra = Object.entries(options.style)
      .map(([key, value]) => `${id}.style.${key}: ${value}`)
      .join("\n");
    return `${edge}\n${extra}`;
  }
  return edge;
}

function header(title, direction = "right") {
  return [
    `vars: {`,
    `  d2-config: {`,
    `    layout-engine: elk`,
    `    theme-id: 101`,
    `  }`,
    `}`,
    `direction: ${direction}`,
    `title: ${d2String(title)}`,
    "",
  ].join("\n");
}

function buildArchitectureD2(model) {
  return [
    header(model.title),
    `Core: "5G核心网控制面" {`,
    node("AUSF", "AUSF\n认证服务", { shape: "rectangle" }),
    node("PCF", "PCF\n策略控制", { shape: "rectangle" }),
    node("NEF", "NEF\n能力开放", { shape: "rectangle" }),
    node("AMF", "AMF\n接入移动性", { shape: "rectangle" }),
    node("SMF", "SMF\n会话管理", { shape: "rectangle" }),
    `SBA: "SBA服务化架构总线"`,
    `AUSF -> SBA`,
    `PCF -> SBA`,
    `NEF -> SBA`,
    `AMF -> SBA`,
    `SMF -> SBA`,
    `}`,
    "",
    `Access: "接入网与终端层" {`,
    node("UE", "UE\n用户终端"),
    node("gNodeB", "gNodeB\n5G基站"),
    node("eNodeB", "eNodeB\n4G基站"),
    node("CU", "CU\n集中单元"),
    node("DU", "DU\n分布单元"),
    node("MEP_Access", "MEP\n边缘平台下沉"),
    `UE -> gNodeB`,
    `UE -> eNodeB`,
    `gNodeB -> CU`,
    `gNodeB -> DU`,
    `DU -> MEP_Access`,
    `}`,
    "",
    `Edge: "用户面与MEC边缘计算层" {`,
    node("UPF", "UPF\n用户面转发"),
    node("SP_GW", "S/P-GW\n4G网关"),
    node("MME", "MME\n移动性管理"),
    node("MEC_Function", "MEC Function\nAF / M&O / MEP / APP / LDNS"),
    node("DN", "DN\n数据网络"),
    `UPF -> DN: "用户数据流"`,
    `SP_GW -> UPF`,
    `MME -> UPF`,
    `MEC_Function -> DN: "就近卸载"`,
    `}`,
    "",
    `SBA -> UPF: "控制策略"`,
    `NEF -> MEC_Function: "能力开放接口"`,
    `MEP_Access -> MEC_Function: "边缘协同"`,
  ].join("\n");
}

function buildLoopD2(model) {
  return [
    header(model.title),
    node("Observe", "观察\nObservations", { shape: "rectangle" }),
    `Orientation: "认知处理 Orientation" {`,
    node("Genetic", "遗传背景\nGenetic heritage"),
    node("Culture", "文化传统\nCultural traditions"),
    node("Experience", "过往经验\nPrevious experiences"),
    node("Info", "新信息\nNew information"),
    node("Analysis", "分析与综合\nAnalysis & synthesis"),
    `Genetic -> Analysis`,
    `Culture -> Analysis`,
    `Experience -> Analysis`,
    `Info -> Analysis`,
    `}`,
    node("Decision", "决策（假设）\nDecision (hypothesis)"),
    node("Action", "行动（测试）\nAction (test)"),
    `Observe -> Orientation: "信息输入"`,
    `Orientation -> Decision: "形成假设"`,
    `Decision -> Action: "执行验证"`,
    `Action -> Observe: "反馈"`,
    `Action -> Orientation: "认知更新"`,
  ].join("\n");
}

function buildComparisonD2(model) {
  return [
    header(model.title),
    `Waterfall: "瀑布式项目管理模型" {`,
    `direction: down`,
    node("Req", "需求分析"),
    node("Design", "系统设计"),
    node("Dev", "开发实现"),
    node("Test", "测试验证"),
    node("Maintain", "运行与维护"),
    `Req -> Design -> Dev -> Test -> Maintain`,
    `}`,
    "",
    `Agile: "敏捷迭代生命周期" {`,
    node("Initial", "初始规划"),
    node("Planning", "规划"),
    node("Requirements", "需求"),
    node("AnalysisDesign", "分析与设计"),
    node("Implementation", "开发"),
    node("Testing", "测试"),
    node("Evaluation", "评估"),
    node("Deployment", "部署"),
    `Initial -> Planning`,
    `Planning -> Requirements -> AnalysisDesign -> Implementation -> Testing -> Evaluation`,
    `Evaluation -> Planning: "反馈"`,
    `Testing -> Deployment: "增量发布"`,
    `}`,
    "",
    `Waterfall -> Agile: "线性管控 vs 循环迭代"`,
  ].join("\n");
}

function buildResearchD2(model) {
  return [
    header(model.title),
    `Input: "① 输入与对抗样本" {`,
    node("Clean_Graph", "Clean Graph"),
    node("Attack_Proxy", "Attack Proxy\nrandom / DICE / Mettack"),
    node("Perturbed_Graph", "Perturbed Graph"),
    `Clean_Graph -> Attack_Proxy -> Perturbed_Graph`,
    `}`,
    "",
    `SearchSpace: "② Robust Search Space for GNNs" {`,
    node("Mask", "Graph Structure Mask\nA × M → masked graph"),
    node("Message_Passing", "Message Passing Layer\nCorrelation / Aggr / Comb"),
    node("Ops", "Identity / LRA / NFS / NIE / VPO"),
    node("Skip", "Skip Connection\nId / Zero"),
    node("Layer_Aggregation", "Layer Aggregation\nConcat / Max / LSTM"),
    node("Supernet", "Supernet\nsingle-path one-shot"),
    `Mask -> Message_Passing`,
    `Ops -> Mask`,
    `Message_Passing -> Skip`,
    `Message_Passing -> Layer_Aggregation`,
    `Skip -> Supernet`,
    `Layer_Aggregation -> Supernet`,
    `}`,
    "",
    `Search: "③ Search with Robustness Metric" {`,
    node("Evolution", "Evolutionary Search\ncrossover / mutation"),
    node("Metric", "Robustness Metric\nACCval + λR(α)"),
    node("Feedback", "Search Feedback\ntop-k candidates"),
    `Evolution -> Metric -> Feedback -> Evolution`,
    `}`,
    "",
    `Output: "④ 输出与验证" {`,
    node("Robust_GNN", "Robust GNN\nfinal architecture"),
    node("Validation", "Validation\naccuracy & robustness"),
    `Robust_GNN -> Validation`,
    `}`,
    "",
    `Input -> SearchSpace`,
    `SearchSpace -> Search`,
    `Search -> Output`,
    `Feedback -> Supernet: "更新候选路径"`,
  ].join("\n");
}

function buildGenericD2(model) {
  const terms = model.terms.length >= 3 ? model.terms.slice(0, 7) : ["输入理解", "结构规划", "模块编排", "图形渲染", "结果导出"];
  const ids = terms.map(safeId);
  const lines = [
    header(model.title),
    node("Input", "输入描述\n文本/文档"),
    node("Output", "可编辑SVG\n矢量示意图"),
  ];
  terms.forEach((term, index) => {
    lines.push(node(ids[index], term));
  });
  lines.push(`Input -> ${ids[0]}`);
  for (let i = 0; i < ids.length - 1; i += 1) lines.push(`${ids[i]} -> ${ids[i + 1]}`);
  lines.push(`${ids[ids.length - 1]} -> Output`);
  return lines.join("\n");
}

function buildD2Source(model, text) {
  if (model.type === "architecture") return buildArchitectureD2(model, text);
  if (model.type === "loop") return buildLoopD2(model, text);
  if (model.type === "comparison") return buildComparisonD2(model, text);
  if (model.type === "research_pipeline") return buildResearchD2(model, text);
  return buildGenericD2(model, text);
}

async function renderD2Svg(source, options = {}) {
  const { D2 } = await import("@terrastruct/d2");
  const d2 = new D2();
  const result = await d2.compile(source, {
    layout: options.layout || "elk",
    themeID: options.themeID || 101,
    sketch: Boolean(options.sketch),
  });
  const svg = await d2.render(result.diagram, {
    ...result.renderOptions,
    noXMLTag: true,
    pad: options.pad ?? 80,
    scale: options.scale ?? 1,
  });
  return svg.replace(/<svg\s/, '<svg role="img" ');
}

module.exports = {
  buildD2Source,
  renderD2Svg,
  safeId,
};
