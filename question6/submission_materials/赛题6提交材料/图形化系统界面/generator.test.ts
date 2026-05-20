const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const { generateDiagram } = require("./generator.ts");

const repoRoot = path.resolve(__dirname, "..", "..");
const sampleDir = path.join(
  repoRoot,
  "赛题6 AI自动生成示意图_样例集",
  "赛题6 AI自动生成示意图_样例集",
  "dataset"
);

function readSample(name) {
  return fs.readFileSync(path.join(sampleDir, name), "utf8");
}

function assertSvg(result, expectedType) {
  assert.equal(typeof result.svg, "string");
  assert.match(result.svg, /^<svg[\s>]/);
  assert.match(result.svg, /<title>/);
  assert.match(result.svg, /<desc>/);
  assert.match(result.svg, /<g id="/);
  assert.equal(result.model.type, expectedType);
  assert.ok(result.svg.length > 5000, "SVG should contain editable diagram content");
}

function assertContains(svg, terms) {
  for (const term of terms) {
    assert.ok(svg.includes(term), `expected SVG to include ${term}`);
  }
}

function assertDoesNotContain(svg, terms) {
  for (const term of terms) {
    assert.ok(!svg.includes(term), `expected SVG not to include ${term}`);
  }
}

function assertDomainRequest(input, expectedTitle, expectedTerms) {
  const result = generateDiagram(input);
  assertSvg(result, "generic");
  assert.equal(result.model.title, expectedTitle);
  assert.deepEqual(
    result.artifacts.flowLayout.nodes.map((node) => node.label),
    expectedTerms,
    `${input} should render domain-specific flow nodes`
  );
  assertContains(result.svg, [expectedTitle, ...expectedTerms.slice(0, 4)]);
  assertDoesNotContain(result.svg, ["输入理解", "结构规划", "模块编排", "图形渲染", "结果导出"]);
  return result;
}

function assertUnknownTopicRequest(input, expectedTitle, expectedTopic) {
  const result = assertDomainRequest(input, expectedTitle, [
    `${expectedTopic}目标确认`,
    `${expectedTopic}信息收集`,
    `${expectedTopic}方案规划`,
    `${expectedTopic}执行推进`,
    `${expectedTopic}过程检查`,
    `${expectedTopic}结果确认`,
    `${expectedTopic}复盘优化`,
  ]);
  assert.equal(result.model.requestedTopic, expectedTopic);
  return result;
}

function assertStrictOriginalFlow(input, expectedTerms) {
  const result = generateDiagram(input);
  assertSvg(result, "generic");
  assert.equal(result.model.strictMode, true, `${input} should use strict original-text mode`);
  assert.deepEqual(
    result.artifacts.flowLayout.nodes.map((node) => node.label),
    expectedTerms,
    `${input} should preserve exactly the explicitly listed business nodes`
  );
  assert.deepEqual(result.model.inferredTerms, [], `${input} should not add inferred business nodes`);
  assertContains(result.svg, expectedTerms);
  assertDoesNotContain(result.svg, [
    "库存不足",
    "补货处理",
    "通知客户",
    "订单完成",
    "OODA",
    "观察",
    "认知处理",
    "5G",
    "MEC",
    "GNN",
    "Graph Neural",
    "瀑布",
    "敏捷",
  ]);
  return result;
}

function extractBoxTextBaselines(svg, groupId) {
  const group = svg.match(new RegExp(`<g id="${groupId}">([\\s\\S]*?)</g>`));
  assert.ok(group, `expected SVG to include group ${groupId}`);
  return [...group[1].matchAll(/<text\b([^>]*)>/g)].map((match) => {
    const attrs = match[1];
    const y = Number((attrs.match(/\by="([^"]+)"/) || [])[1]);
    const size = Number((attrs.match(/\bfont-size="([^"]+)"/) || [])[1]);
    return { y, size };
  });
}

function assertBoxTextDoesNotOverlap(svg, groupId) {
  const texts = extractBoxTextBaselines(svg, groupId);
  assert.ok(texts.length >= 2, `${groupId} should have title and subtitle text`);
  const [title, subtitle] = texts;
  const minGap = Math.max(15, Math.round(title.size * 0.85));
  assert.ok(
    subtitle.y - title.y >= minGap,
    `${groupId} title/subtitle baselines are too close: ${subtitle.y - title.y}px`
  );
}

function run() {
  const mec = generateDiagram(readSample("5G核心网与MEC融合架构_描述.txt"));
  assertSvg(mec, "architecture");
  assertContains(mec.svg, ["AUSF", "PCF", "NEF", "AMF", "SMF", "UPF", "MEC", "MEP", "DN"]);
  assertBoxTextDoesNotOverlap(mec.svg, "enodeb");
  assertBoxTextDoesNotOverlap(mec.svg, "spgw");
  assertBoxTextDoesNotOverlap(mec.svg, "mme");

  const ooda = generateDiagram(readSample("OODA.Boyd_描述.txt"));
  assertSvg(ooda, "loop");
  assertContains(ooda.svg, ["观察", "认知处理", "决策（假设）", "行动（测试）", "反馈"]);

  const robust = generateDiagram(readSample("Robust Graph Neural Architecture Search_描述.txt"));
  assertSvg(robust, "research_pipeline");
  assertContains(robust.svg, [
    "Clean Graph",
    "Attack Proxy",
    "Perturbed Graph",
    "Message Passing",
    "Mask",
    "Supernet",
    "Robustness Metric",
  ]);

  const waterfall = generateDiagram(readSample("Waterfall_vs_iterative_描述.txt"));
  assertSvg(waterfall, "comparison");
  assertContains(waterfall.svg, ["瀑布式项目管理模型", "敏捷迭代生命周期", "需求分析", "反馈"]);

  const generic = generateDiagram("企业知识库系统包含采集、清洗、索引、检索和治理模块，并向客服与研发门户提供能力。");
  assertSvg(generic, "generic");
  assertContains(generic.svg, ["采集", "清洗", "索引", "检索", "治理"]);
  assertContains(generic.svg, [
    "generic-bg-gradient",
    "generic-node-shadow",
    "generic-grid-pattern",
    "generic-title-rule",
    "generic-step-badge-0",
    "generic-edge-underlay",
    "generic-quality-shell",
  ]);
  assert.match(
    generic.svg,
    /id="generic-edge-0"[^>]*data-from="flow-[^"]+"[^>]*data-to="flow-[^"]+"/,
    "generic visible arrows should carry editable from/to metadata"
  );
  assert.match(
    generic.svg,
    /id="generic-edge-0-underlay"[^>]*data-from="flow-[^"]+"[^>]*data-to="flow-[^"]+"/,
    "generic arrow underlays should carry the same editable from/to metadata"
  );
  assert.match(
    generic.svg,
    /data-edge-role="visible"/,
    "generic visible arrows should be distinguishable from editable underlays"
  );

  assertStrictOriginalFlow("医院分诊系统包含患者登记、症状采集、科室推荐、医生接诊。", [
    "患者登记",
    "症状采集",
    "科室推荐",
    "医生接诊",
  ]);

  assertStrictOriginalFlow("供应链风险监测包含数据采集、异常识别、风险评级、预警推送。", [
    "数据采集",
    "异常识别",
    "风险评级",
    "预警推送",
  ]);

  assertStrictOriginalFlow("订单系统包含订单接收、库存校验、物流发货。", [
    "订单接收",
    "库存校验",
    "物流发货",
  ]);

  assertDomainRequest("给我生成一套足球运动的流程图", "足球运动流程图", [
    "场地与装备检查",
    "热身训练",
    "分队与站位",
    "开球",
    "传接配合",
    "进攻组织",
    "射门得分",
    "防守回撤",
    "赛后拉伸复盘",
  ]);

  assertDomainRequest("帮我画线上商城从下单到发货的流程图", "线上商城流程图", [
    "浏览选品",
    "提交订单",
    "支付确认",
    "商家备货",
    "物流发货",
    "收货确认",
    "售后评价",
  ]);

  assertDomainRequest("做一个学生请假审批流程", "学生请假审批流程图", [
    "填写请假申请",
    "提交证明材料",
    "班主任审核",
    "院系审批",
    "教务备案",
    "通知审批结果",
    "返校销假归档",
  ]);

  assertDomainRequest("医院挂号就诊流程图", "医院挂号就诊流程图", [
    "选择科室",
    "预约挂号",
    "签到取号",
    "候诊叫号",
    "医生问诊",
    "检查缴费",
    "取药治疗",
    "复诊随访",
  ]);

  const loan = assertDomainRequest("我需要一个从用户注册、实名认证、提交贷款申请、风控审核到放款还款的流程图", "贷款申请流程图", [
    "用户注册",
    "实名认证",
    "提交贷款申请",
    "风控审核",
    "放款还款",
  ]);
  assert.notEqual(loan.model.requestedTopic, "我需要一个", "request wrapper words should not be treated as the diagram topic");
  assert.notEqual(loan.model.requestedTopic, "用户注册、实名认证、提交贷款申请、风控审核到放款还款", "explicit step lists should not be treated as a single topic");
  assert.ok(!loan.svg.includes("我需要一个"), "request wrapper words should not appear in generated diagram copy");

  assertDomainRequest("画一下咖啡店点单到出餐流程", "咖啡店点单出餐流程图", [
    "顾客点单",
    "收银确认",
    "制作排队",
    "饮品制作",
    "出餐叫号",
    "顾客取餐",
    "服务反馈",
  ]);

  assertDomainRequest("随便帮我做一个社区垃圾分类投放流程图", "社区垃圾分类投放流程图", [
    "垃圾识别",
    "分类投放",
    "桶点检查",
    "误投提醒",
    "满溢上报",
    "清运交接",
    "数据复盘",
  ]);

  assertUnknownTopicRequest("给我搞一个婚礼策划流程图", "婚礼策划流程图", "婚礼策划");
  assertUnknownTopicRequest("想看一下无人机巡检流程图", "无人机巡检流程图", "无人机巡检");
  assertUnknownTopicRequest("帮忙绘制宠物领养流程图", "宠物领养流程图", "宠物领养");
}

run();
console.log("generator tests passed");
