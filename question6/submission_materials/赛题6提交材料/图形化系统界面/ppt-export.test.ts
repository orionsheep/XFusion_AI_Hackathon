const assert = require("node:assert");
const JSZip = require("jszip");

const { generateDiagram } = require("./generator.ts");
const { buildDiagramPrimitives, renderDiagramSpecToSvg } = require("./diagram-render-core.ts");
const { buildPptxFileName, createEditablePptxFromSpec, createEditablePptxFromSvg, extractSvgPrimitives } = require("./ppt-export.ts");

function slideOffsets(slideXml) {
  return [...String(slideXml || "").matchAll(/<a:off x="(-?\d+)" y="(-?\d+)"/g)].map((match) => ({
    x: Number(match[1]),
    y: Number(match[2]),
  }));
}

function svgPointToEmu(x, y, viewBox = { x: 0, y: 0, w: 1000, h: 750 }) {
  const slideW = 13.333;
  const slideH = 7.5;
  const safe = 0.22;
  const emuPerInch = 914400;
  const scale = Math.min((slideW - safe * 2) / viewBox.w, (slideH - safe * 2) / viewBox.h);
  const offsetX = (slideW - viewBox.w * scale) / 2;
  const offsetY = (slideH - viewBox.h * scale) / 2;
  return {
    x: Math.round((offsetX + (x - viewBox.x) * scale) * emuPerInch),
    y: Math.round((offsetY + (y - viewBox.y) * scale) * emuPerInch),
  };
}

async function run() {
  const result = generateDiagram("企业知识库系统包含采集、清洗、索引、检索、治理、客服门户、研发门户和运营看板模块。");
  const spec = {
    title: "企业知识库流程图",
    diagramType: "flow",
    nodes: [
      { id: "collect", label: "采集", description: "获取原始内容" },
      { id: "clean", label: "清洗", description: "规范化数据" },
      { id: "index", label: "索引", description: "构建检索索引" },
      { id: "search", label: "检索", description: "用户查询" },
    ],
    edges: [
      { id: "edge-1", from: "collect", to: "clean", label: "处理" },
      { id: "edge-2", from: "clean", to: "index", label: "构建" },
      { id: "edge-3", from: "index", to: "search", label: "服务" },
    ],
    annotations: ["支持可编辑导出"],
  };
  const primitives = extractSvgPrimitives(result.svg);
  const shared = buildDiagramPrimitives(spec);

  assert.ok(primitives.rects.length >= 8, "SVG parser should preserve rectangle nodes as editable PPT shapes");
  assert.ok(primitives.texts.some((item) => item.text.includes("采集")), "SVG parser should preserve generated text labels");
  assert.ok(primitives.lines.length >= 4, "SVG parser should preserve simple connectors as editable PPT lines");
  assert.equal(buildPptxFileName("企业流程/结构:示意图"), "企业流程_结构_示意图.pptx");
  assert.equal(shared.nodes.length, spec.nodes.length, "shared primitives should preserve node cardinality");
  assert.equal(
    shared.connectors.filter((item) => item.role === "visible").length,
    spec.edges.length,
    "shared primitives should expose one visible connector per semantic edge"
  );

  const denseSpec = {
    title: "Dense Arrow Smoke",
    diagramType: "architecture",
    nodes: [
      { id: "dom", label: "DOM Root" },
      { id: "container", label: "Container" },
      { id: "svg", label: "SVG Canvas" },
      { id: "speed", label: "Speed Dial" },
      { id: "gear", label: "Gear Indicator" },
      { id: "state", label: "State Compute" },
      { id: "export", label: "Export" },
    ],
    edges: [
      { id: "dense-1", from: "dom", to: "container", label: "mount" },
      { id: "dense-2", from: "dom", to: "svg", label: "draw" },
      { id: "dense-3", from: "dom", to: "speed", label: "controls" },
      { id: "dense-4", from: "dom", to: "gear", label: "controls" },
      { id: "dense-5", from: "dom", to: "state", label: "state" },
      { id: "dense-6", from: "container", to: "svg", label: "hosts" },
      { id: "dense-7", from: "svg", to: "speed", label: "renders" },
      { id: "dense-8", from: "speed", to: "gear", label: "feeds" },
      { id: "dense-9", from: "gear", to: "state", label: "feeds" },
      { id: "dense-10", from: "state", to: "export", label: "exports" },
      { id: "dense-11", from: "container", to: "state", label: "sync" },
      { id: "dense-12", from: "svg", to: "export", label: "download" },
    ],
  };
  const denseShared = buildDiagramPrimitives(denseSpec);
  const denseVisible = denseShared.connectors.filter((item) => item.role === "visible");
  const denseOutDegree = denseVisible.reduce((counts, edge) => counts.set(edge.from, (counts.get(edge.from) || 0) + 1), new Map());
  assert.equal(denseShared.spec.edges.length, denseSpec.edges.length, "dense render should preserve semantic extraction data");
  assert.ok(denseVisible.length <= denseSpec.nodes.length - 1, "dense SVG/PPT should render a clean backbone, not every semantic edge");
  assert.ok(Math.max(...denseOutDegree.values()) <= 2, "dense SVG/PPT should prevent one node from pointing everywhere");
  const denseSvg = renderDiagramSpecToSvg(denseSpec);
  assert.ok(
    (denseSvg.match(/data-edge-role="visible"/g) || []).length <= denseSpec.nodes.length - 1,
    "shared SVG output should apply the same visible-arrow simplification"
  );

  const connectorSvg = `
    <svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
      <defs><marker id="arrow" markerWidth="10" markerHeight="10"></marker></defs>
      <path id="curve-c" d="M 10 10 C 50 80 100 80 140 10" fill="none" stroke="#2563eb" stroke-width="3" marker-end="url(#arrow)" />
      <path id="curve-q" d="M 20 120 Q 80 40 140 120" fill="none" stroke="#16a34a" stroke-width="2" stroke-dasharray="8 6" marker-end="url(#arrow)" />
      <polyline id="poly-a" points="10,160 60,180 140,160" fill="none" stroke="#dc2626" stroke-width="2" marker-end="url(#arrow)" />
    </svg>
  `;
  const connectorPrimitives = extractSvgPrimitives(connectorSvg);
  const cubicSegments = connectorPrimitives.lines.filter((line) => line.sourceId === "curve-c");
  const quadraticSegments = connectorPrimitives.lines.filter((line) => line.sourceId === "curve-q");
  const polylineSegments = connectorPrimitives.lines.filter((line) => line.sourceId === "poly-a");
  assert.ok(cubicSegments.length > 1, "cubic SVG paths should be approximated as multiple editable PPT line segments");
  assert.ok(quadraticSegments.length > 1, "quadratic SVG paths should be approximated as multiple editable PPT line segments");
  assert.equal(polylineSegments.length, 2, "polyline SVG connectors should preserve each visible segment");
  assert.equal(cubicSegments.filter((line) => line.arrow).length, 1, "only the last cubic segment should keep the PPT arrowhead");
  assert.equal(quadraticSegments.filter((line) => line.arrow).length, 1, "only the last quadratic segment should keep the PPT arrowhead");
  assert.equal(polylineSegments.filter((line) => line.arrow).length, 1, "only the last polyline segment should keep the PPT arrowhead");
  assert.equal(quadraticSegments.at(0).dashType, "dash", "dashed SVG connectors should stay dashed in PPT");
  assert.equal(cubicSegments.at(-1).arrow, true, "cubic arrowhead should stay on the final segment");
  assert.equal(quadraticSegments.at(-1).arrow, true, "quadratic arrowhead should stay on the final segment");
  assert.equal(polylineSegments.at(-1).arrow, true, "polyline arrowhead should stay on the final segment");

  const pptx = createEditablePptxFromSpec(spec, {
    title: spec.title,
    notes: "Generated from shared DiagramSpec primitives",
  });
  const buffer = await pptx.write({ outputType: "nodebuffer" });
  assert.ok(Buffer.isBuffer(buffer), "PPTX export should produce a Node buffer in tests");
  assert.ok(buffer.length > 5000, "PPTX export should contain editable slide content");
  assert.equal(buffer[0], 0x50, "PPTX should be a zip package");
  assert.equal(buffer[1], 0x4b, "PPTX should be a zip package");

  const xmlSpec = {
    title: "Shared Render Smoke",
    diagramType: "flow",
    nodes: [
      { id: "paper", label: "Paper Input", description: "source document" },
      { id: "layout", label: "Shared Layout", description: "one primitive model" },
      { id: "ppt", label: "Editable PPT", description: "native PowerPoint shapes" },
    ],
    edges: [
      { id: "xml-edge-1", from: "paper", to: "layout", label: "plan" },
      { id: "xml-edge-2", from: "layout", to: "ppt", label: "export" },
    ],
  };
  const xmlPptx = createEditablePptxFromSpec(xmlSpec, {
    title: xmlSpec.title,
    notes: "Generated from shared DiagramSpec primitives",
  });
  const xmlBuffer = await xmlPptx.write({ outputType: "nodebuffer" });
  const zip = await JSZip.loadAsync(xmlBuffer);
  const slideXml = await zip.file("ppt/slides/slide1.xml").async("string");
  assert.ok(slideXml.includes("Paper Input"), "PPTX XML should preserve node text from the shared spec");
  assert.ok(slideXml.includes("Editable PPT"), "PPTX XML should preserve downstream node text");
  assert.ok((slideXml.match(/<p:sp[\s>]/g) || []).length >= xmlSpec.nodes.length, "PPTX XML should contain editable shape/text nodes");
  assert.equal((slideXml.match(/<p:pic[\s>]/g) || []).length, 0, "PPTX XML should not degrade to a single picture");
  assert.equal(
    (slideXml.match(/prst="line"/g) || []).length,
    xmlSpec.edges.length,
    "PPTX XML should contain one editable line shape per semantic connector"
  );
  assert.equal(
    (slideXml.match(/<a:tailEnd/g) || []).length,
    xmlSpec.edges.length,
    "PPTX XML should preserve arrowheads on semantic connectors"
  );

  const svgFromSpec = renderDiagramSpecToSvg(spec);
  const parsedFromSharedSvg = extractSvgPrimitives(svgFromSpec);
  assert.ok(parsedFromSharedSvg.texts.length >= spec.nodes.length, "shared SVG render should contain node texts");
  assert.ok(
    parsedFromSharedSvg.lines.length >= spec.edges.length,
    "shared SVG render should contain at least the semantic connector set"
  );

  const fallbackPptx = createEditablePptxFromSvg(result.svg, {
    title: result.model.title,
    notes: "Generated from local SVG fallback",
  });
  const fallbackBuffer = await fallbackPptx.write({ outputType: "nodebuffer" });
  assert.ok(Buffer.isBuffer(fallbackBuffer), "SVG fallback path should still produce pptx output");

  const editedSvg = `
    <svg viewBox="0 0 1000 750" xmlns="http://www.w3.org/2000/svg">
      <rect id="edited-node" x="500" y="320" width="160" height="80" rx="8" fill="#ffffff" stroke="#2563eb" />
      <text id="edited-label" x="580" y="365" font-size="24" font-weight="700" text-anchor="middle" fill="#172033">Edited Node</text>
    </svg>
  `;
  const editedPptx = createEditablePptxFromSvg(editedSvg, {
    title: "Edited DOM Export",
    notes: "Generated from the latest edited SVG DOM",
  });
  const editedBuffer = await editedPptx.write({ outputType: "nodebuffer" });
  const editedZip = await JSZip.loadAsync(editedBuffer);
  const editedSlideXml = await editedZip.file("ppt/slides/slide1.xml").async("string");
  const expected = svgPointToEmu(500, 320);
  assert.ok(editedSlideXml.includes("Edited Node"), "PPTX XML should preserve edited SVG text");
  assert.ok(
    slideOffsets(editedSlideXml).some((offset) => Math.abs(offset.x - expected.x) < 2500 && Math.abs(offset.y - expected.y) < 2500),
    "PPTX export should use the latest edited SVG coordinates, not stale pre-edit positions"
  );
  assert.equal((editedSlideXml.match(/<p:pic[\s>]/g) || []).length, 0, "edited SVG PPTX export should stay editable, not picture-only");
}

run()
  .then(() => {
    console.log("ppt export tests passed");
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
