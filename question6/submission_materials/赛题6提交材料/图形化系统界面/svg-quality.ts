// @ts-nocheck
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AutoDiagramSvgQuality = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function decodeXml(value) {
    return String(value || "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&");
  }

  function attrsToObject(source) {
    const attrs = {};
    String(source || "").replace(/([:\w-]+)="([^"]*)"/g, (_match, key, value) => {
      attrs[key] = decodeXml(value);
      return "";
    });
    return attrs;
  }

  function displayWidth(text) {
    let width = 0;
    for (const ch of String(text || "")) {
      width += /[\u3400-\u9FFF\uF900-\uFAFF]/.test(ch) ? 2 : 1;
    }
    return width;
  }

  function estimateLineWidth(text, fontSize) {
    return Math.max(2, displayWidth(text) * fontSize * 0.48);
  }

  function rectsOverlap(a, b, padding = 0) {
    return !(
      a.x + a.w + padding <= b.x ||
      b.x + b.w + padding <= a.x ||
      a.y + a.h + padding <= b.y ||
      b.y + b.h + padding <= a.y
    );
  }

  function extractTextBoxes(svg) {
    const boxes = [];
    String(svg || "").replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi, (_match, rawAttrs, content) => {
      const attrs = attrsToObject(rawAttrs);
      const fontSize = Number.parseFloat(attrs["font-size"] || "14");
      const anchor = attrs["text-anchor"] || "start";
      const textId = attrs.id || "";
      let baseX = Number.parseFloat(attrs.x || "0");
      let baseY = Number.parseFloat(attrs.y || "0");
      const lines = [];
      content.replace(/<tspan\b([^>]*)>([\s\S]*?)<\/tspan>/gi, (_tspan, rawTspanAttrs, rawText) => {
        const tspanAttrs = attrsToObject(rawTspanAttrs);
        const lineX = Number.parseFloat(tspanAttrs.x || String(baseX));
        const dy = Number.parseFloat(tspanAttrs.dy || "0");
        if (!Number.isFinite(baseY)) baseY = 0;
        const lineY = lines.length ? lines[lines.length - 1].baseline + dy : baseY + dy;
        lines.push({
          text: decodeXml(String(rawText).replace(/<[^>]+>/g, "").trim()),
          x: Number.isFinite(lineX) ? lineX : baseX,
          baseline: Number.isFinite(lineY) ? lineY : baseY,
        });
        return "";
      });
      if (!lines.length) {
        lines.push({
          text: decodeXml(String(content).replace(/<[^>]+>/g, "").trim()),
          x: Number.isFinite(baseX) ? baseX : 0,
          baseline: Number.isFinite(baseY) ? baseY : 0,
        });
      }
      lines.forEach((line, index) => {
        if (!line.text) return;
        const w = estimateLineWidth(line.text, fontSize);
        const h = fontSize * 1.08;
        const x = anchor === "middle" ? line.x - w / 2 : anchor === "end" ? line.x - w : line.x;
        boxes.push({
          id: textId || `text-${boxes.length}`,
          text: line.text,
          x,
          y: line.baseline - fontSize * 0.82,
          w,
          h,
          fontSize,
          lineIndex: index,
        });
      });
      return "";
    });
    return boxes;
  }

  function findTextOverlapIssues(svg, options = {}) {
    const boxes = extractTextBoxes(svg);
    const padding = options.padding ?? 1.5;
    const issues = [];
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        if (a.id && a.id === b.id) continue;
        if (!rectsOverlap(a, b, padding)) continue;
        issues.push(`${a.text} overlaps ${b.text}`);
      }
    }
    return issues;
  }

  return {
    displayWidth,
    estimateLineWidth,
    extractTextBoxes,
    findTextOverlapIssues,
    rectsOverlap,
  };
});
