// @ts-nocheck
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AutoDiagramRenderCore = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DIAGRAM_TYPES = new Set(["architecture", "flow", "comparison", "loop", "research_pipeline", "swimlane", "generic"]);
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
  };

  function normalizedForMatch(value) {
    return String(value || "")
      .normalize("NFKC")
      .replace(/\s+/g, "")
      .toLowerCase();
  }

  function displayWidth(text) {
    let width = 0;
    for (const char of String(text || "")) {
      const code = char.codePointAt(0) || 0;
      width += code <= 0x7f ? 1 : 2;
    }
    return width;
  }

  function truncateLabel(label, maxChineseChars = 18, maxAsciiChars = 36) {
    const clean = String(label || "")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return "";
    const maxWidth = Math.max(maxAsciiChars, maxChineseChars * 2);
    if (displayWidth(clean) <= maxWidth) return clean;
    let result = "";
    let width = 0;
    for (const char of clean) {
      const next = width + (char.codePointAt(0) <= 0x7f ? 1 : 2);
      if (next > maxWidth - 1) break;
      result += char;
      width = next;
    }
    return `${result}…`;
  }

  function wrapText(text, maxWidth, maxLines = 3) {
    const clean = String(text || "")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return [];
    const lines = [];
    let line = "";
    let width = 0;
    for (const char of clean) {
      const charWidth = char.codePointAt(0) <= 0x7f ? 1 : 2;
      if (width + charWidth > maxWidth && line) {
        lines.push(line);
        line = char;
        width = charWidth;
        if (lines.length >= maxLines - 1) break;
      } else {
        line += char;
        width += charWidth;
      }
    }
    const rest = clean.slice(lines.join("").length).trim();
    if (lines.length < maxLines) {
      const last = rest ? truncateLabel(rest, maxWidth / 2, maxWidth) : line;
      if (last) lines.push(last);
    }
    if (!lines.length && line) lines.push(line);
    return lines.slice(0, maxLines);
  }

  function safeId(raw, fallbackIndex) {
    const cleaned = String(raw || "")
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    return cleaned || `id-${fallbackIndex}`;
  }

  function uniqueId(raw, used, fallbackIndex) {
    let base = safeId(raw, fallbackIndex);
    let id = base;
    let serial = 2;
    while (used.has(id)) {
      id = `${base}-${serial}`;
      serial += 1;
    }
    used.add(id);
    return id;
  }

  function escapeXml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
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
          titleSize: node.label.length > 9 ? 14 : 16,
        });
      });
      return { width, height: 780, layout };
    }

    const columns =
      spec.diagramType === "comparison"
        ? 2
        : spec.diagramType === "architecture" || spec.diagramType === "swimlane"
          ? Math.min(4, Math.ceil(Math.sqrt(count + 2)))
          : Math.min(5, Math.max(3, Math.ceil(Math.sqrt(count * 1.6))));
    const gapX = 46;
    const gapY = 58;
    const gridW = columns * nodeW + (columns - 1) * gapX;
    const startX = Math.round((width - gridW) / 2);
    spec.nodes.forEach((node, index) => {
      const col = index % columns;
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

  function nodeStyle(index) {
    const pairs = [
      [COLORS.blueSoft, COLORS.blue],
      [COLORS.tealSoft, COLORS.teal],
      ["#F8FAFC", "#475569"],
      [COLORS.greenSoft, COLORS.green],
      [COLORS.amberSoft, COLORS.amber],
      ["#F1F5F9", "#334155"],
    ];
    const [fill, stroke] = pairs[index % pairs.length];
    return { fill, stroke };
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

  function connectorPath(x1, y1, x2, y2) {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }

  function edgeVisualLimit(spec) {
    const nodeCount = spec.nodes.length;
    const edgeCount = spec.edges.length;
    if (edgeCount <= Math.max(4, nodeCount)) return edgeCount;
    if (spec.diagramType === "loop") return Math.min(edgeCount, nodeCount);
    return Math.max(1, Math.min(edgeCount, nodeCount - 1, 10));
  }

  function edgeVisualScore(edge, index, order, layout) {
    const fromIndex = order.get(edge.from) ?? 0;
    const toIndex = order.get(edge.to) ?? 0;
    const from = layout.get(edge.from);
    const to = layout.get(edge.to);
    if (!from || !to) return -Infinity;
    const gap = Math.abs(toIndex - fromIndex);
    const forward = toIndex > fromIndex;
    const fromCenter = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
    const toCenter = { x: to.x + to.w / 2, y: to.y + to.h / 2 };
    const sameRow = Math.abs(toCenter.y - fromCenter.y) <= Math.max(from.h, to.h) * 0.7;
    const sameColumn = Math.abs(toCenter.x - fromCenter.x) <= Math.max(from.w, to.w) * 0.7;
    const distance = Math.hypot(toCenter.x - fromCenter.x, toCenter.y - fromCenter.y);
    let score = forward ? 90 : -55;
    score += Math.max(0, 58 - gap * 13);
    if (gap === 1) score += 48;
    if (sameRow || sameColumn) score += 28;
    if (edge.label) score += 4;
    score -= distance / 120;
    score -= index * 0.01;
    return score;
  }

  function selectVisibleEdges(spec, layout) {
    const limit = edgeVisualLimit(spec);
    if (limit >= spec.edges.length) return spec.edges.slice();

    const order = new Map(spec.nodes.map((node, index) => [node.id, index]));
    const ranked = spec.edges
      .map((edge, index) => ({
        edge,
        index,
        score: edgeVisualScore(edge, index, order, layout),
      }))
      .sort((a, b) => b.score - a.score || a.index - b.index);
    const selected = [];
    const selectedIds = new Set();
    const usedPairs = new Set();
    const outDegree = new Map();
    const inDegree = new Map();

    for (const candidate of ranked) {
      if (selected.length >= limit) break;
      const { edge } = candidate;
      const pairKey = `${edge.from}->${edge.to}`;
      if (usedPairs.has(pairKey)) continue;
      const fromOut = outDegree.get(edge.from) || 0;
      const toIn = inDegree.get(edge.to) || 0;
      if (fromOut >= 2 || toIn >= 2) continue;
      selected.push(candidate);
      selectedIds.add(edge.id);
      usedPairs.add(pairKey);
      outDegree.set(edge.from, fromOut + 1);
      inDegree.set(edge.to, toIn + 1);
    }

    if (selected.length < Math.min(limit, spec.nodes.length - 1)) {
      for (const candidate of ranked) {
        if (selected.length >= limit) break;
        if (selectedIds.has(candidate.edge.id)) continue;
        const fromOut = outDegree.get(candidate.edge.from) || 0;
        if (fromOut >= 2) continue;
        selected.push(candidate);
        selectedIds.add(candidate.edge.id);
        outDegree.set(candidate.edge.from, fromOut + 1);
      }
    }

    return spec.edges.filter((edge) => selectedIds.has(edge.id));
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

  function buildDiagramPrimitives(inputSpec, renderOptions = {}) {
    const spec = normalizeDiagramSpec(inputSpec);
    const { width, height, layout } = layoutSpec(spec);

    const canvas = {
      width,
      height,
      bgColor: COLORS.bg,
      grid: {
        x: 42,
        y: 104,
        w: width - 84,
        h: height - 176,
        rx: 12,
        fill: "#FFFFFF",
        stroke: "#D8DEE9",
        opacity: 0.94,
      },
      title: spec.title,
      subtitle: `${spec.diagramType} · Kimi K2.6 structured planning`,
    };

    const nodes = spec.nodes.map((node, index) => {
      const box = layout.get(node.id);
      const palette = nodeStyle(index);
      return {
        id: node.id,
        nodeId: node.id,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        text: {
          label: node.label,
          description: node.description || "",
        },
        style: {
          fill: palette.fill,
          stroke: palette.stroke,
          strokeWidth: 1.7,
          radius: 9,
          titleSize: box.titleSize || 16,
          descSize: 11,
          accentFill: palette.stroke,
          accentOpacity: 0.22,
        },
        zIndex: 40,
      };
    });

    const connectors = [];
    const labels = [];
    const occupiedLabels = [];
    const labelUsage = new Map();
    const nodeBoxes = Array.from(layout.values()).map((box) => expandedBox(box, 10));
    const visibleEdges = selectVisibleEdges(spec, layout);
    const isSimplified = visibleEdges.length < spec.edges.length;
    const shouldRenderEdgeLabels = !isSimplified && visibleEdges.length <= 10;

    visibleEdges.forEach((edge, index) => {
      const from = layout.get(edge.from);
      const to = layout.get(edge.to);
      if (!from || !to) return;
      const points = edgePoints(from, to);
      const pathD = connectorPath(points.x1, points.y1, points.x2, points.y2);
      connectors.push({
        id: `${edge.id}-underlay`,
        edgeId: edge.id,
        from: edge.from,
        to: edge.to,
        role: "underlay",
        x1: points.x1,
        y1: points.y1,
        x2: points.x2,
        y2: points.y2,
        d: pathD,
        style: {
          stroke: COLORS.line,
          strokeWidth: isSimplified ? 4 : 5,
          opacity: isSimplified ? 0.05 : 0.08,
          lineCap: "round",
          dashed: false,
          arrow: false,
        },
        zIndex: 20,
      });
      connectors.push({
        id: edge.id,
        edgeId: edge.id,
        from: edge.from,
        to: edge.to,
        role: "visible",
        x1: points.x1,
        y1: points.y1,
        x2: points.x2,
        y2: points.y2,
        d: pathD,
        style: {
          stroke: COLORS.line,
          strokeWidth: isSimplified ? 2.1 : 2.3,
          opacity: 0.95,
          lineCap: "round",
          dashed: false,
          arrow: true,
        },
        zIndex: 30,
      });

      if (!shouldRenderEdgeLabels) return;
      if (!edge.label) return;
      const label = truncateLabel(edge.label, 7, 16);
      if (!label) return;
      const labelKey = normalizedForMatch(label);
      const usedCount = labelUsage.get(labelKey) || 0;
      labelUsage.set(labelKey, usedCount + 1);
      if (spec.edges.length > 12 && usedCount >= 2) return;

      const labelWidth = Math.min(128, Math.max(54, displayWidth(label) * 7 + 22));
      const labelHeight = 24;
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
        if (spec.edges.length > 10) return;
        const fallback = candidates[0];
        placement = {
          x: Math.round(fallback.x - labelWidth / 2),
          y: Math.round(fallback.y - labelHeight / 2),
          w: labelWidth,
          h: labelHeight,
        };
      }
      occupiedLabels.push(expandedBox(placement, 6));
      labels.push({
        id: `${edge.id}-label`,
        edgeId: edge.id,
        x: placement.x,
        y: placement.y,
        w: placement.w,
        h: placement.h,
        text: label,
        style: {
          fill: "#F8FAFC",
          stroke: "#CBD5E1",
          strokeWidth: 1,
          radius: 12,
          textColor: COLORS.line,
          textSize: 11,
          textWeight: 800,
        },
        zIndex: 35,
      });
    });

    const groups = spec.groups.map((group, index) => {
      const boxes = group.nodeIds.map((id) => layout.get(id)).filter(Boolean);
      if (!boxes.length) return null;
      const minX = Math.min(...boxes.map((box) => box.x)) - 22;
      const minY = Math.min(...boxes.map((box) => box.y)) - 34;
      const maxX = Math.max(...boxes.map((box) => box.x + box.w)) + 22;
      const maxY = Math.max(...boxes.map((box) => box.y + box.h)) + 22;
      const stroke = [COLORS.blue, COLORS.teal, COLORS.amber, COLORS.green, COLORS.purple, COLORS.rose][index % 6];
      return {
        id: group.id,
        groupId: group.id,
        x: minX,
        y: minY,
        w: maxX - minX,
        h: maxY - minY,
        text: group.label,
        style: {
          fill: "#FFFFFF",
          stroke,
          strokeWidth: 1.2,
          radius: 12,
          opacity: 0.38,
          textColor: stroke,
          textSize: 13,
          textWeight: 800,
        },
        zIndex: 10,
      };
    }).filter(Boolean);

    const notes = [...spec.annotations, ...spec.missingInfoWarnings].slice(0, 4);
    return {
      spec,
      colors: COLORS,
      canvas,
      nodes,
      connectors,
      labels,
      groups,
      notes,
      markerId: renderOptions.markerId || "arrow",
    };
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

  function renderDiagramSpecToSvg(inputSpec) {
    const primitives = buildDiagramPrimitives(inputSpec);
    const { spec, canvas, groups, connectors, labels, nodes, notes, markerId } = primitives;
    const body = [];
    body.push(`<rect id="ai-bg" x="0" y="0" width="${canvas.width}" height="${canvas.height}" fill="${canvas.bgColor}"/>`);
    body.push(`<rect id="ai-grid" x="${canvas.grid.x}" y="${canvas.grid.y}" width="${canvas.grid.w}" height="${canvas.grid.h}" rx="${canvas.grid.rx}" fill="${canvas.grid.fill}" stroke="${canvas.grid.stroke}" opacity="${canvas.grid.opacity}"/>`);
    body.push(textBlock(canvas.width / 2, 48, canvas.title, { size: 28, weight: 900, fill: COLORS.ink, maxWidth: 44, maxLines: 1 }));
    body.push(textBlock(canvas.width / 2, 76, canvas.subtitle, { size: 13, weight: 700, fill: COLORS.muted, maxWidth: 60, maxLines: 1 }));

    groups.forEach((group) => {
      body.push(`<g id="${escapeXml(group.id)}" data-group-id="${escapeXml(group.groupId)}">`);
      body.push(
        rect(`${group.id}-shape`, group.x, group.y, group.w, group.h, {
          fill: group.style.fill,
          stroke: group.style.stroke,
          strokeWidth: group.style.strokeWidth,
          radius: group.style.radius,
          opacity: group.style.opacity,
        })
      );
      body.push(textBlock(group.x + 16, group.y + 22, group.text, { anchor: "start", size: group.style.textSize, weight: group.style.textWeight, fill: group.style.textColor, maxWidth: 18, maxLines: 1 }));
      body.push(`</g>`);
    });

    nodes.forEach((node) => {
      const desc = node.text.description
        ? textBlock(node.x + node.w / 2, node.y + node.h - 24, node.text.description, {
            size: node.style.descSize,
            weight: 500,
            fill: COLORS.muted,
            maxWidth: Math.floor(node.w / 7),
            maxLines: 2,
          })
        : "";
      body.push(`<g id="${escapeXml(node.id)}" data-node-id="${escapeXml(node.nodeId)}">`);
      body.push(
        rect(`${node.id}-shape`, node.x, node.y, node.w, node.h, {
          fill: node.style.fill,
          stroke: node.style.stroke,
          strokeWidth: node.style.strokeWidth,
          radius: node.style.radius,
        })
      );
      body.push(`<rect id="${escapeXml(node.id)}-accent" x="${node.x + 1}" y="${node.y + 1}" width="${node.w - 2}" height="7" rx="7" fill="${node.style.accentFill}" opacity="${node.style.accentOpacity}"/>`);
      body.push(
        textBlock(node.x + node.w / 2, node.y + 35, node.text.label, {
          size: node.style.titleSize,
          weight: 800,
          fill: COLORS.ink,
          maxWidth: Math.floor(node.w / 8),
          maxLines: 2,
        })
      );
      if (desc) body.push(desc);
      body.push(`</g>`);
    });

    connectors.forEach((line) => {
      body.push(
        `<path id="${escapeXml(line.id)}" data-from="${escapeXml(line.from)}" data-to="${escapeXml(line.to)}" data-edge-role="${escapeXml(line.role)}" d="${line.d}" fill="none" stroke="${line.style.stroke}" stroke-width="${line.style.strokeWidth}" stroke-linecap="${line.style.lineCap}"${line.style.arrow ? ` marker-end="url(#${escapeXml(markerId)})"` : ""}${line.style.opacity !== undefined ? ` opacity="${line.style.opacity}"` : ""}/>`
      );
    });

    labels.forEach((label) => {
      const cx = label.x + label.w / 2;
      const cy = label.y + label.h / 2 + 4;
      body.push(`<g id="${escapeXml(label.id)}" data-edge-label="${escapeXml(label.edgeId)}">`);
      body.push(
        `<rect id="${escapeXml(label.id)}-bg" x="${label.x}" y="${label.y}" width="${label.w}" height="${label.h}" rx="${label.style.radius}" fill="${label.style.fill}" stroke="${label.style.stroke}" stroke-width="${label.style.strokeWidth}" opacity="0.94"/>`
      );
      body.push(`<text x="${cx}" y="${cy}" font-size="${label.style.textSize}" font-weight="${label.style.textWeight}" fill="${label.style.textColor}" text-anchor="middle">${escapeXml(label.text)}</text>`);
      body.push(`</g>`);
    });

    if (notes.length) {
      body.push(rect("ai-notes", 74, canvas.height - 70, canvas.width - 148, 40, { fill: "#F8FAFC", stroke: "#CBD5E1", strokeWidth: 1.1, radius: 8 }));
      body.push(textBlock(94, canvas.height - 45, notes.join(" · "), { anchor: "start", size: 12, weight: 700, fill: COLORS.muted, maxWidth: 120, maxLines: 1 }));
    }

    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvas.width} ${canvas.height}" width="${canvas.width}" height="${canvas.height}" role="img">`,
      `<title>${escapeXml(spec.title)}</title>`,
      `<desc>${escapeXml("AI planned editable SVG diagram from document text")}</desc>`,
      `<defs>`,
      `<marker id="${escapeXml(markerId)}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${COLORS.line}"/></marker>`,
      `<style>text{font-family:"Microsoft YaHei","Noto Sans CJK SC","Segoe UI",Arial,sans-serif;letter-spacing:0}</style>`,
      `</defs>`,
      `<g id="diagram-ai-spec" data-renderer="kimi-k2.6-agent">${body.join("")}</g>`,
      `</svg>`,
    ].join("");
  }

  return {
    COLORS,
    DIAGRAM_TYPES,
    MAX_NODES,
    buildDiagramPrimitives,
    normalizeDiagramSpec,
    renderDiagramSpecToSvg,
    wrapText,
  };
});
