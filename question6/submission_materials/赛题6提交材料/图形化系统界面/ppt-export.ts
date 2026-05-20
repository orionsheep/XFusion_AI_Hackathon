// @ts-nocheck
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AutoDiagramPptExport = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const PptxGenJS = require("pptxgenjs");
  const { buildDiagramPrimitives, normalizeDiagramSpec } = require("./diagram-render-core.ts");

  const SLIDE_W = 13.333;
  const SLIDE_H = 7.5;
  const SAFE = 0.22;
  const BODY_FONT = "Microsoft YaHei";
  const FALLBACK_FONT = "SimSun";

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

  function color(value, fallback = "333333") {
    const raw = String(value || "").trim();
    if (!raw || raw === "none") return fallback;
    if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.slice(1).toUpperCase();
    if (/^[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
    return fallback;
  }

  function number(value, fallback = 0) {
    const parsed = Number.parseFloat(String(value || ""));
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function stripDefs(svg) {
    return String(svg || "").replace(/<defs[\s\S]*?<\/defs>/gi, "");
  }

  function parseViewBox(svg) {
    const match = String(svg || "").match(/viewBox="([^"]+)"/i);
    if (!match) return { x: 0, y: 0, w: 1024, h: 768 };
    const [x, y, w, h] = match[1].split(/\s+/).map((item) => Number.parseFloat(item));
    return {
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
      w: Number.isFinite(w) ? w : 1024,
      h: Number.isFinite(h) ? h : 768,
    };
  }

  function extractRects(svg) {
    const body = stripDefs(svg);
    const rects = [];
    body.replace(/<rect\b([^>]*)\/?>/gi, (_match, rawAttrs) => {
      const attrs = attrsToObject(rawAttrs);
      if (attrs.id === "canvas-background") return "";
      rects.push({
        id: attrs.id || "",
        x: number(attrs.x),
        y: number(attrs.y),
        w: number(attrs.width),
        h: number(attrs.height),
        rx: number(attrs.rx),
        fill: attrs.fill || "FFFFFF",
        stroke: attrs.stroke || "CBD5E1",
        strokeWidth: number(attrs["stroke-width"], 1),
        opacity: number(attrs.opacity, 1),
      });
      return "";
    });
    return rects.filter((rect) => rect.w > 0 && rect.h > 0);
  }

  function extractTexts(svg) {
    const body = stripDefs(svg);
    const texts = [];
    body.replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi, (_match, rawAttrs, content) => {
      const attrs = attrsToObject(rawAttrs);
      const lines = [];
      let lastX = number(attrs.x);
      content.replace(/<tspan\b([^>]*)>([\s\S]*?)<\/tspan>/gi, (_tspan, rawTspanAttrs, text) => {
        const tspanAttrs = attrsToObject(rawTspanAttrs);
        lastX = number(tspanAttrs.x, lastX);
        lines.push(decodeXml(String(text).replace(/<[^>]+>/g, "").trim()));
        return "";
      });
      if (!lines.length) {
        lines.push(decodeXml(String(content).replace(/<[^>]+>/g, "").trim()));
      }
      const cleanLines = lines.filter(Boolean);
      if (!cleanLines.length) return "";
      texts.push({
        id: attrs.id || "",
        x: number(attrs.x, lastX),
        y: number(attrs.y),
        text: cleanLines.join("\n"),
        lines: cleanLines,
        fontSize: number(attrs["font-size"], 14),
        bold: number(attrs["font-weight"], 400) >= 700,
        fill: attrs.fill || "172033",
        anchor: attrs["text-anchor"] || "start",
      });
      return "";
    });
    return texts;
  }

  function makeLineSegment(from, to, attrs, arrow) {
    const dashType = attrs["stroke-dasharray"] && attrs["stroke-dasharray"] !== "none" ? "dash" : "solid";
    return {
      sourceId: attrs.id || "",
      x1: from.x,
      y1: from.y,
      x2: to.x,
      y2: to.y,
      stroke: attrs.stroke || "64748B",
      strokeWidth: number(attrs["stroke-width"], 2),
      dashType,
      arrow,
    };
  }

  function addPointSegments(lines, points, attrs) {
    if (!points || points.length < 2) return;
    const markerEnd = Boolean(attrs["marker-end"]);
    for (let index = 1; index < points.length; index += 1) {
      lines.push(makeLineSegment(points[index - 1], points[index], attrs, markerEnd && index === points.length - 1));
    }
  }

  function quadraticPoint(p0, p1, p2, t) {
    const mt = 1 - t;
    return {
      x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
      y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    };
  }

  function cubicPoint(p0, p1, p2, p3, t) {
    const mt = 1 - t;
    return {
      x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
      y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y,
    };
  }

  function parsePolylinePoints(points) {
    return String(points || "")
      .trim()
      .split(/[\s]+/)
      .map((pair) => {
        const [x, y] = pair.split(/,/).map((item) => Number.parseFloat(item));
        return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
      })
      .filter(Boolean);
  }

  function tokenizePath(d) {
    return String(d || "").match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) || [];
  }

  function isPathCommand(token) {
    return /^[a-zA-Z]$/.test(token || "");
  }

  function parsePathSubpaths(d) {
    const tokens = tokenizePath(d);
    const subpaths = [];
    let index = 0;
    let command = "";
    let current = { x: 0, y: 0 };
    let start = null;
    let points = [];

    const readNumber = () => {
      if (index >= tokens.length || isPathCommand(tokens[index])) return null;
      const value = Number.parseFloat(tokens[index]);
      index += 1;
      return Number.isFinite(value) ? value : null;
    };
    const hasNumber = () => index < tokens.length && !isPathCommand(tokens[index]);
    const pushCurrentPath = () => {
      if (points.length > 1) subpaths.push(points);
      points = [];
    };
    const absolutePoint = (x, y, absolute) => ({
      x: absolute ? x : current.x + x,
      y: absolute ? y : current.y + y,
    });
    const pushPoint = (point) => {
      current = point;
      points.push(point);
    };

    while (index < tokens.length) {
      if (isPathCommand(tokens[index])) {
        command = tokens[index];
        index += 1;
      }
      if (!command) break;

      const op = command.toUpperCase();
      const absolute = command === command.toUpperCase();

      if (op === "M") {
        let first = true;
        while (hasNumber()) {
          const x = readNumber();
          const y = readNumber();
          if (x === null || y === null) break;
          const point = absolutePoint(x, y, absolute);
          if (first) {
            pushCurrentPath();
            points = [point];
            current = point;
            start = point;
            first = false;
          } else {
            pushPoint(point);
          }
        }
        command = absolute ? "L" : "l";
      } else if (op === "L") {
        while (hasNumber()) {
          const x = readNumber();
          const y = readNumber();
          if (x === null || y === null) break;
          pushPoint(absolutePoint(x, y, absolute));
        }
      } else if (op === "H") {
        while (hasNumber()) {
          const x = readNumber();
          if (x === null) break;
          pushPoint({ x: absolute ? x : current.x + x, y: current.y });
        }
      } else if (op === "V") {
        while (hasNumber()) {
          const y = readNumber();
          if (y === null) break;
          pushPoint({ x: current.x, y: absolute ? y : current.y + y });
        }
      } else if (op === "Q") {
        while (hasNumber()) {
          const x1 = readNumber();
          const y1 = readNumber();
          const x = readNumber();
          const y = readNumber();
          if ([x1, y1, x, y].some((value) => value === null)) break;
          const from = current;
          const control = absolutePoint(x1, y1, absolute);
          const end = absolutePoint(x, y, absolute);
          for (let step = 1; step <= 8; step += 1) {
            pushPoint(quadraticPoint(from, control, end, step / 8));
          }
        }
      } else if (op === "C") {
        while (hasNumber()) {
          const x1 = readNumber();
          const y1 = readNumber();
          const x2 = readNumber();
          const y2 = readNumber();
          const x = readNumber();
          const y = readNumber();
          if ([x1, y1, x2, y2, x, y].some((value) => value === null)) break;
          const from = current;
          const control1 = absolutePoint(x1, y1, absolute);
          const control2 = absolutePoint(x2, y2, absolute);
          const end = absolutePoint(x, y, absolute);
          for (let step = 1; step <= 10; step += 1) {
            pushPoint(cubicPoint(from, control1, control2, end, step / 10));
          }
        }
      } else if (op === "Z") {
        if (start) pushPoint(start);
      } else {
        break;
      }
    }

    pushCurrentPath();
    return subpaths;
  }

  function extractLines(svg) {
    const body = stripDefs(svg);
    const lines = [];
    body.replace(/<line\b([^>]*)\/?>/gi, (_match, rawAttrs) => {
      const attrs = attrsToObject(rawAttrs);
      lines.push({
        x1: number(attrs.x1),
        y1: number(attrs.y1),
        x2: number(attrs.x2),
        y2: number(attrs.y2),
        stroke: attrs.stroke || "64748B",
        strokeWidth: number(attrs["stroke-width"], 2),
        sourceId: attrs.id || "",
        dashType: attrs["stroke-dasharray"] && attrs["stroke-dasharray"] !== "none" ? "dash" : "solid",
        arrow: Boolean(attrs["marker-end"]),
      });
      return "";
    });
    body.replace(/<polyline\b([^>]*)\/?>/gi, (_match, rawAttrs) => {
      const attrs = attrsToObject(rawAttrs);
      addPointSegments(lines, parsePolylinePoints(attrs.points), attrs);
      return "";
    });
    body.replace(/<path\b([^>]*)\/?>/gi, (_match, rawAttrs) => {
      const attrs = attrsToObject(rawAttrs);
      const d = attrs.d || "";
      parsePathSubpaths(d).forEach((points) => addPointSegments(lines, points, attrs));
      return "";
    });
    return lines.filter((line) => Math.abs(line.x2 - line.x1) + Math.abs(line.y2 - line.y1) > 2);
  }

  function extractSvgPrimitives(svg) {
    return {
      viewBox: parseViewBox(svg),
      rects: extractRects(svg),
      texts: extractTexts(svg),
      lines: extractLines(svg),
    };
  }

  function buildPptxFileName(name) {
    const base = String(name || "generated-diagram")
      .replace(/[\\/:*?"<>|]+/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    return `${base || "generated-diagram"}.pptx`;
  }

  function makeScaler(viewBox) {
    const scale = Math.min((SLIDE_W - SAFE * 2) / viewBox.w, (SLIDE_H - SAFE * 2) / viewBox.h);
    const offsetX = (SLIDE_W - viewBox.w * scale) / 2;
    const offsetY = (SLIDE_H - viewBox.h * scale) / 2;
    return {
      x: (value) => offsetX + (value - viewBox.x) * scale,
      y: (value) => offsetY + (value - viewBox.y) * scale,
      s: (value) => value * scale,
      font: (value, ratio = 0.86) => Math.max(7, value * scale * ratio),
    };
  }

  function pptLineBox(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      w: Math.max(0.001, Math.abs(dx)),
      h: Math.max(0.001, Math.abs(dy)),
      flipH: dx < 0,
      flipV: dy < 0,
    };
  }

  function createPptxBase(options = {}) {
    const pptx = new PptxGenJS();
    pptx.layout = "LAYOUT_WIDE";
    pptx.author = "AutoDiagram Local";
    pptx.subject = "Editable SVG diagram export";
    pptx.title = options.title || "Generated Diagram";
    pptx.company = "AutoDiagram";
    pptx.lang = "zh-CN";
    pptx.theme = {
      headFontFace: BODY_FONT,
      bodyFontFace: FALLBACK_FONT,
      lang: "zh-CN",
    };
    return pptx;
  }

  function addTextWithBox(slide, value, box, style = {}) {
    if (!value) return;
    slide.addText(String(value), {
      x: box.x,
      y: box.y,
      w: Math.max(0.08, box.w),
      h: Math.max(0.08, box.h),
      margin: 0,
      fit: "shrink",
      fontFace: style.fontFace || BODY_FONT,
      fontSize: style.fontSize || 12,
      bold: Boolean(style.bold),
      color: color(style.color || "172033", "172033"),
      align: style.align || "left",
      valign: style.valign || "mid",
      breakLine: false,
      transparency: style.transparency || 0,
    });
  }

  function createEditablePptxFromPrimitives(primitives, options = {}) {
    const pptx = createPptxBase(options);
    const slide = pptx.addSlide();
    const viewBox = {
      x: 0,
      y: 0,
      w: primitives.canvas.width,
      h: primitives.canvas.height,
    };
    const scale = makeScaler(viewBox);

    slide.background = { color: color(primitives.canvas.bgColor, "F6F8FB") };

    slide.addShape(pptx.ShapeType.roundRect, {
      x: scale.x(primitives.canvas.grid.x),
      y: scale.y(primitives.canvas.grid.y),
      w: scale.s(primitives.canvas.grid.w),
      h: scale.s(primitives.canvas.grid.h),
      rectRadius: Math.min(0.2, scale.s(primitives.canvas.grid.rx) / 4),
      fill: { color: color(primitives.canvas.grid.fill, "FFFFFF"), transparency: Math.round((1 - primitives.canvas.grid.opacity) * 100) },
      line: { color: color(primitives.canvas.grid.stroke, "D8DEE9"), width: 0.6 },
    });

    const titleW = Math.min(scale.s(primitives.canvas.width * 0.75), SLIDE_W - SAFE * 2);
    addTextWithBox(
      slide,
      primitives.canvas.title,
      {
        x: (SLIDE_W - titleW) / 2,
        y: scale.y(24),
        w: titleW,
        h: scale.s(40),
      },
      { fontSize: scale.font(28, 0.82), bold: true, color: "172033", align: "center" }
    );

    addTextWithBox(
      slide,
      primitives.canvas.subtitle,
      {
        x: (SLIDE_W - titleW) / 2,
        y: scale.y(60),
        w: titleW,
        h: scale.s(22),
      },
      { fontSize: scale.font(13, 0.86), bold: true, color: "5D697A", align: "center" }
    );

    const groups = primitives.groups.slice().sort((a, b) => a.zIndex - b.zIndex);
    groups.forEach((group) => {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: scale.x(group.x),
        y: scale.y(group.y),
        w: scale.s(group.w),
        h: scale.s(group.h),
        rectRadius: Math.min(0.18, scale.s(group.style.radius) / 4),
        fill: { color: color(group.style.fill, "FFFFFF"), transparency: Math.round((1 - (group.style.opacity ?? 1)) * 100) },
        line: { color: color(group.style.stroke, "CBD5E1"), width: Math.max(0.3, group.style.strokeWidth * 0.34) },
      });
      addTextWithBox(
        slide,
        group.text,
        {
          x: scale.x(group.x + 14),
          y: scale.y(group.y + 10),
          w: scale.s(group.w - 28),
          h: scale.s(20),
        },
        { fontSize: scale.font(group.style.textSize || 13, 0.86), bold: true, color: group.style.textColor, align: "left" }
      );
    });

    const connectors = primitives.connectors.filter((line) => line.role === "visible").sort((a, b) => a.zIndex - b.zIndex);
    connectors.forEach((line) => {
      const x1 = scale.x(line.x1);
      const y1 = scale.y(line.y1);
      const x2 = scale.x(line.x2);
      const y2 = scale.y(line.y2);
      const box = pptLineBox(x1, y1, x2, y2);
      slide.addShape(pptx.ShapeType.line, {
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        flipH: box.flipH,
        flipV: box.flipV,
        line: {
          color: color(line.style.stroke, "64748B"),
          width: Math.max(0.45, (line.style.strokeWidth || 2.5) * 0.32),
          dashType: line.style.dashed ? "dash" : "solid",
          beginArrowType: "none",
          endArrowType: line.style.arrow ? "triangle" : "none",
        },
      });
    });

    const labels = primitives.labels.slice().sort((a, b) => a.zIndex - b.zIndex);
    labels.forEach((label) => {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: scale.x(label.x),
        y: scale.y(label.y),
        w: scale.s(label.w),
        h: scale.s(label.h),
        rectRadius: Math.min(0.18, scale.s(label.style.radius) / 4),
        fill: { color: color(label.style.fill, "F8FAFC"), transparency: 6 },
        line: { color: color(label.style.stroke, "CBD5E1"), width: Math.max(0.3, (label.style.strokeWidth || 1) * 0.36) },
      });
      addTextWithBox(
        slide,
        label.text,
        {
          x: scale.x(label.x + 6),
          y: scale.y(label.y + 2),
          w: scale.s(label.w - 12),
          h: scale.s(label.h - 4),
        },
        {
          fontSize: scale.font(label.style.textSize || 11, 0.9),
          bold: true,
          color: label.style.textColor || "64748B",
          align: "center",
        }
      );
    });

    const nodes = primitives.nodes.slice().sort((a, b) => a.zIndex - b.zIndex);
    nodes.forEach((node) => {
      slide.addShape(node.style.radius ? pptx.ShapeType.roundRect : pptx.ShapeType.rect, {
        x: scale.x(node.x),
        y: scale.y(node.y),
        w: scale.s(node.w),
        h: scale.s(node.h),
        rectRadius: node.style.radius ? Math.min(0.2, scale.s(node.style.radius) / 4) : undefined,
        fill: { color: color(node.style.fill, "FFFFFF"), transparency: 0 },
        line: { color: color(node.style.stroke, "64748B"), width: Math.max(0.4, (node.style.strokeWidth || 1.7) * 0.36) },
      });
      slide.addShape(pptx.ShapeType.roundRect, {
        x: scale.x(node.x + 1),
        y: scale.y(node.y + 1),
        w: scale.s(node.w - 2),
        h: scale.s(7),
        rectRadius: Math.min(0.16, scale.s(7) / 4),
        fill: { color: color(node.style.accentFill, "2563EB"), transparency: Math.round((1 - (node.style.accentOpacity || 0.22)) * 100) },
        line: { color: color(node.style.accentFill, "2563EB"), transparency: 100, width: 0.01 },
      });

      addTextWithBox(
        slide,
        node.text.label,
        {
          x: scale.x(node.x + 12),
          y: scale.y(node.y + 16),
          w: scale.s(node.w - 24),
          h: scale.s(28),
        },
        {
          fontSize: scale.font(node.style.titleSize || 16, 0.86),
          bold: true,
          color: "172033",
          align: "center",
        }
      );

      if (node.text.description) {
        addTextWithBox(
          slide,
          node.text.description,
          {
            x: scale.x(node.x + 10),
            y: scale.y(node.y + node.h - 30),
            w: scale.s(node.w - 20),
            h: scale.s(22),
          },
          {
            fontSize: scale.font(node.style.descSize || 11, 0.9),
            color: "5D697A",
            align: "center",
          }
        );
      }
    });

    if (Array.isArray(primitives.notes) && primitives.notes.length) {
      const noteText = primitives.notes.join(" · ");
      slide.addShape(pptx.ShapeType.roundRect, {
        x: scale.x(74),
        y: scale.y(primitives.canvas.height - 70),
        w: scale.s(primitives.canvas.width - 148),
        h: scale.s(40),
        rectRadius: Math.min(0.18, scale.s(8) / 4),
        fill: { color: "F8FAFC", transparency: 0 },
        line: { color: "CBD5E1", width: 0.4 },
      });
      addTextWithBox(
        slide,
        noteText,
        {
          x: scale.x(90),
          y: scale.y(primitives.canvas.height - 58),
          w: scale.s(primitives.canvas.width - 170),
          h: scale.s(24),
        },
        {
          fontSize: scale.font(12, 0.9),
          bold: true,
          color: "5D697A",
          align: "left",
        }
      );
    }

    if (options.notes) {
      slide.addNotes(String(options.notes));
    }
    return pptx;
  }

  function createEditablePptxFromSpec(spec, options = {}) {
    const normalized = normalizeDiagramSpec(spec || {});
    const primitives = buildDiagramPrimitives(normalized);
    return createEditablePptxFromPrimitives(primitives, {
      ...options,
      title: options.title || normalized.title,
    });
  }

  async function downloadEditablePptxFromSpec(spec, options = {}) {
    const pptx = createEditablePptxFromSpec(spec, options);
    const fileName = options.fileName || buildPptxFileName(options.title || spec?.title);
    await pptx.writeFile({ fileName });
    return fileName;
  }

  // Deprecated compatibility path. Keeps old callers working when only SVG is available.
  function createEditablePptxFromSvg(svg, options = {}) {
    const pptx = createPptxBase(options);
    const primitives = extractSvgPrimitives(svg);
    const scale = makeScaler(primitives.viewBox);
    const slide = pptx.addSlide();
    slide.background = { color: "F6F8FB" };

    primitives.rects.forEach((rect) => {
      slide.addShape(rect.rx ? pptx.ShapeType.roundRect : pptx.ShapeType.rect, {
        x: scale.x(rect.x),
        y: scale.y(rect.y),
        w: scale.s(rect.w),
        h: scale.s(rect.h),
        rectRadius: rect.rx ? Math.min(0.12, scale.s(rect.rx) / 4) : undefined,
        fill: { color: color(rect.fill, "FFFFFF"), transparency: Math.round((1 - rect.opacity) * 100) },
        line: { color: color(rect.stroke, "CBD5E1"), width: Math.max(0.35, rect.strokeWidth * 0.35) },
      });
    });

    primitives.lines.forEach((line) => {
      const x1 = scale.x(line.x1);
      const y1 = scale.y(line.y1);
      const x2 = scale.x(line.x2);
      const y2 = scale.y(line.y2);
      const box = pptLineBox(x1, y1, x2, y2);
      slide.addShape(pptx.ShapeType.line, {
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        flipH: box.flipH,
        flipV: box.flipV,
        line: {
          color: color(line.stroke, "64748B"),
          width: Math.max(0.5, line.strokeWidth * 0.45),
          dashType: line.dashType || "solid",
          beginArrowType: "none",
          endArrowType: line.arrow ? "triangle" : "none",
        },
      });
    });

    primitives.texts.forEach((text) => {
      const fontSize = scale.font(text.fontSize);
      const longest = Math.max(...text.lines.map((line) => line.length), 1);
      const width = Math.max(0.35, scale.s(longest * text.fontSize * 0.58));
      const height = Math.max(0.22, scale.s(text.lines.length * text.fontSize * 1.38));
      const align = text.anchor === "middle" ? "center" : text.anchor === "end" ? "right" : "left";
      const x = text.anchor === "middle" ? scale.x(text.x) - width / 2 : text.anchor === "end" ? scale.x(text.x) - width : scale.x(text.x);
      slide.addText(text.text, {
        x,
        y: scale.y(text.y - text.fontSize),
        w: width,
        h: height,
        margin: 0,
        fit: "shrink",
        fontFace: BODY_FONT,
        fontSize,
        bold: text.bold,
        color: color(text.fill, "172033"),
        align,
        valign: "mid",
        breakLine: false,
      });
    });

    if (options.notes) {
      slide.addNotes(String(options.notes));
    }
    return pptx;
  }

  async function downloadEditablePptxFromSvg(svg, options = {}) {
    const pptx = createEditablePptxFromSvg(svg, options);
    const fileName = options.fileName || buildPptxFileName(options.title);
    await pptx.writeFile({ fileName });
    return fileName;
  }

  return {
    buildPptxFileName,
    createEditablePptxFromSpec,
    downloadEditablePptxFromSpec,
    // Deprecated but kept for compatibility.
    createEditablePptxFromSvg,
    downloadEditablePptxFromSvg,
    extractSvgPrimitives,
  };
});
