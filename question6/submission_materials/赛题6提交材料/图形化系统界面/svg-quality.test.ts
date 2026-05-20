const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const { generateDiagram } = require("./generator.ts");
const { findTextOverlapIssues } = require("./svg-quality.ts");

const sampleDir = path.join(
  __dirname,
  "..",
  "..",
  "赛题6 AI自动生成示意图_样例集",
  "赛题6 AI自动生成示意图_样例集",
  "dataset"
);

function readSample(name) {
  return fs.readFileSync(path.join(sampleDir, name), "utf8");
}

function assertNoTextOverlap(name, svg) {
  const issues = findTextOverlapIssues(svg, { padding: 1.5 });
  assert.deepEqual(issues, [], `${name} has overlapping text:\n${issues.slice(0, 12).join("\n")}`);
}

function run() {
  const cases = [
    ["5G核心网与MEC融合架构", readSample("5G核心网与MEC融合架构_描述.txt")],
    ["OODA.Boyd", readSample("OODA.Boyd_描述.txt")],
    ["Robust Graph Neural Architecture Search", readSample("Robust Graph Neural Architecture Search_描述.txt")],
    ["Waterfall_vs_iterative", readSample("Waterfall_vs_iterative_描述.txt")],
    [
      "generic-long-flow",
      "企业智能运营平台包含多渠道数据采集、实时清洗校验、知识索引构建、语义检索服务、权限治理审计、客服门户、研发门户、运营看板、质量评估和持续优化发布模块。",
    ],
  ];

  for (const [name, text] of cases) {
    const result = generateDiagram(text);
    assertNoTextOverlap(name, result.svg);
  }
}

run();
console.log("svg quality tests passed");
