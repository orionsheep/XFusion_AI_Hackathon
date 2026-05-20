const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const { generateDiagram } = require("./generator.ts");
const { buildD2Source, renderD2Svg } = require("./d2-renderer.ts");

const sampleDir = path.join(
  __dirname,
  "..",
  "..",
  "赛题6 AI自动生成示意图_样例集",
  "赛题6 AI自动生成示意图_样例集",
  "dataset"
);

async function run() {
  const text = fs.readFileSync(path.join(sampleDir, "5G核心网与MEC融合架构_描述.txt"), "utf8");
  const diagram = generateDiagram(text);
  const source = buildD2Source(diagram.model, text);
  assert.ok(source.includes("direction: right"));
  assert.ok(source.includes("5G核心网与MEC融合架构"));
  assert.ok(source.includes("AUSF"));
  assert.ok(source.includes("MEC Function"));
  assert.ok(source.includes("NEF -> MEC_Function"));

  const svg = await renderD2Svg(source);
  assert.match(svg, /^<svg[\s>]/);
  assert.ok(svg.includes("data-d2-version"));
  assert.ok(svg.includes("AUSF"));
  assert.ok(svg.length > 8000);
}

run()
  .then(() => {
    console.log("d2 renderer tests passed");
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
