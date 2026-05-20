// @ts-nocheck
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AutoDiagramLayoutEngine = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const PALETTE = {
    ink: "#172033",
    muted: "#5D697A",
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
    graySoft: "#EEF2F7",
  };

  function displayWidth(text) {
    let width = 0;
    for (const ch of String(text || "")) {
      width += /[\u3400-\u9FFF\uF900-\uFAFF]/.test(ch) ? 2 : 1;
    }
    return width;
  }

  function wrapLine(text, maxWidth) {
    const source = String(text || "").trim();
    if (!source) return [""];
    const tokens = source.match(/[A-Za-z0-9_+\-/().]+|[\u3400-\u9FFF]+|[^\s]/g) || [source];
    const lines = [];
    let line = "";
    for (const token of tokens) {
      const joiner = line && /^[A-Za-z0-9_+\-/().]+$/.test(token) && /[A-Za-z0-9_+\-/().]$/.test(line) ? " " : "";
      const candidate = line ? line + joiner + token : token;
      if (displayWidth(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (displayWidth(token) <= maxWidth) {
        line = token;
      } else {
        let chunk = "";
        for (const ch of token) {
          if (displayWidth(chunk + ch) > maxWidth) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        line = chunk;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function wrapText(text, maxWidth, maxLines = 4) {
    const parts = String(text || "")
      .split(/\n|[；;]/)
      .map((part) => part.trim())
      .filter(Boolean);
    const lines = [];
    for (const part of parts.length ? parts : [String(text || "")]) {
      for (const line of wrapLine(part, maxWidth)) {
        if (line) lines.push(line);
        if (lines.length >= maxLines) break;
      }
      if (lines.length >= maxLines) break;
    }
    return lines.length ? lines : [""];
  }

  function unique(values) {
    const out = [];
    const seen = new Set();
    for (const raw of values) {
      const value = String(raw || "").replace(/模块|组件|阶段|节点/g, "").trim();
      if (!value || value.length > 36 || seen.has(value.toLowerCase())) continue;
      seen.add(value.toLowerCase());
      out.push(value);
    }
    return out;
  }

  function extractTerms(text) {
    const terms = [];
    const patterns = [
      /包含([^。；;\n]+)/g,
      /包括([^。；;\n]+)/g,
      /由([^。；;\n]+?)构成/g,
      /经历([^。；;\n]+)/g,
      /依次经历([^。；;\n]+)/g,
      /流程为([^。；;\n]+)/g,
      /步骤为([^。；;\n]+)/g,
    ];
    for (const pattern of patterns) {
      let match;
      while ((match = pattern.exec(String(text || "")))) {
        terms.push(
          ...match[1]
            .replace(/以及/g, "、")
            .replace(/然后/g, "、")
            .replace(/最终/g, "、")
            .replace(/和/g, "、")
            .replace(/与/g, "、")
            .split(/[、,，>→\-]/)
        );
      }
    }
    return unique(terms);
  }

  function safeId(value, index) {
    const raw = String(value || `node-${index}`)
      .replace(/&/g, "and")
      .replace(/[^A-Za-z0-9_\u3400-\u9FFF]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return raw || `node-${index}`;
  }

  function rectsOverlap(a, b, padding = 0) {
    return !(
      a.x + a.w + padding <= b.x ||
      b.x + b.w + padding <= a.x ||
      a.y + a.h + padding <= b.y ||
      b.y + b.h + padding <= a.y
    );
  }

  function createNode(id, label, index, x, y, w, options = {}) {
    const titleSize = options.titleSize || 17;
    const maxTextWidth = Math.max(8, Math.floor((w - 28) / (titleSize * 0.45)));
    const textLines = wrapText(label, maxTextWidth, options.maxLines || 4);
    const lineHeight = titleSize + 5;
    const textBlockHeight = textLines.length * lineHeight;
    const h = Math.max(options.minHeight || 68, textBlockHeight + 28);
    const colorPairs = [
      [PALETTE.tealSoft, PALETTE.teal],
      [PALETTE.amberSoft, PALETTE.amber],
      [PALETTE.purpleSoft, PALETTE.purple],
      [PALETTE.roseSoft, PALETTE.rose],
      [PALETTE.greenSoft, PALETTE.green],
      [PALETTE.blueSoft, PALETTE.blue],
    ];
    const [fill, stroke] = colorPairs[index % colorPairs.length];
    return {
      id,
      label,
      x,
      y,
      w,
      h,
      fill: options.fill || fill,
      stroke: options.stroke || stroke,
      titleSize,
      textLines,
      textBlockHeight,
      maxTextWidth,
    };
  }

  function createFlowLayout(input = {}) {
    const rawTerms = Array.isArray(input.terms) && input.terms.length ? input.terms : extractTerms(input.text);
    const terms = (rawTerms.length >= 3 ? rawTerms : ["输入理解", "结构规划", "模块编排", "图形渲染", "结果导出"]).slice(0, 12);
    const includeMetaEndpoints = input.includeMetaEndpoints !== false;
    const width = Math.max(1024, input.width || 1180);
    const left = 72;
    const right = 72;
    const top = 118;
    const bottom = 92;
    const gapX = terms.length <= 5 ? 42 : 34;
    const gapY = 50;
    const columns = terms.length <= 5 ? terms.length : Math.min(4, Math.ceil(Math.sqrt(terms.length + 1)));
    const contentWidth = width - left - right;
    const cellW = Math.floor((contentWidth - gapX * (columns - 1)) / columns);
    const nodeW = Math.max(140, Math.min(212, cellW - 10));
    const gridW = columns * nodeW + (columns - 1) * gapX;
    const startX = left + Math.floor((contentWidth - gridW) / 2);
    const termTop = top + (includeMetaEndpoints ? 126 : 70);
    const nodes = [];

    let inputNode = null;
    if (includeMetaEndpoints) {
      inputNode = createNode("local-input", "输入描述", 5, left, top, 142, {
        minHeight: 86,
        fill: PALETTE.blueSoft,
        stroke: PALETTE.blue,
        titleSize: 18,
        maxLines: 2,
      });
      nodes.push(inputNode);
    }

    const termNodes = terms.map((term, index) => {
      const col = index % columns;
      const row = Math.floor(index / columns);
      const x = startX + col * (nodeW + gapX);
      const y = termTop + row * 138;
      return createNode(`flow-${safeId(term, index)}`, term, index, x, y, nodeW, {
        titleSize: term.length > 8 ? 15 : 17,
        maxLines: 4,
      });
    });

    const rowHeights = [];
    for (const node of termNodes) {
      const row = Math.floor(termNodes.indexOf(node) / columns);
      rowHeights[row] = Math.max(rowHeights[row] || 0, node.h);
    }
    for (const node of termNodes) {
      const row = Math.floor(termNodes.indexOf(node) / columns);
      const rowY = termTop + rowHeights.slice(0, row).reduce((sum, item) => sum + item + gapY, 0);
      node.y = rowY;
    }
    nodes.push(...termNodes);

    const lastRow = Math.max(0, Math.ceil(termNodes.length / columns) - 1);
    const rowsHeight = rowHeights.reduce((sum, item) => sum + item, 0) + gapY * Math.max(0, rowHeights.length - 1);
    let outputNode = null;
    if (includeMetaEndpoints) {
      const outputY = termTop + rowsHeight + 66;
      outputNode = createNode("local-output", "可编辑 SVG / PNG / PPTX", 4, width - right - 190, outputY, 190, {
        minHeight: 86,
        fill: PALETTE.greenSoft,
        stroke: PALETTE.green,
        titleSize: 17,
        maxLines: 3,
      });
      nodes.push(outputNode);
    }

    const edges = [];
    if (includeMetaEndpoints && inputNode && termNodes[0]) edges.push({ id: "edge-input", from: inputNode.id, to: termNodes[0].id });
    for (let index = 0; index < termNodes.length - 1; index += 1) {
      edges.push({ id: `edge-${index}`, from: termNodes[index].id, to: termNodes[index + 1].id });
    }
    if (includeMetaEndpoints && outputNode && termNodes.length) edges.push({ id: "edge-output", from: termNodes[termNodes.length - 1].id, to: outputNode.id });

    const contentBottom = outputNode ? outputNode.y + outputNode.h : termTop + rowsHeight;
    const height = Math.max(768, contentBottom + bottom);
    return {
      title: input.title || "企业流程结构示意图",
      subtitle: input.subtitle || "本地文本解析生成流程框架图，自动避让节点与文字",
      width,
      height,
      columns,
      rows: lastRow + 1,
      nodes,
      edges,
      quality: ["节点不重叠", "文字自动换行", "画布自适应", "SVG可编辑", "PPTX可编辑"],
    };
  }

  function findLayoutIssues(layout) {
    const issues = [];
    for (let i = 0; i < layout.nodes.length; i += 1) {
      const a = layout.nodes[i];
      if (a.x < 0 || a.y < 0 || a.x + a.w > layout.width || a.y + a.h > layout.height) {
        issues.push(`${a.id} is outside the canvas`);
      }
      if (a.textBlockHeight > a.h - 18) {
        issues.push(`${a.id} text exceeds node height`);
      }
      for (let j = i + 1; j < layout.nodes.length; j += 1) {
        const b = layout.nodes[j];
        if (rectsOverlap(a, b, 12)) {
          issues.push(`${a.id} overlaps ${b.id}`);
        }
      }
    }
    return issues;
  }

  return {
    createFlowLayout,
    displayWidth,
    extractTerms,
    findLayoutIssues,
    rectsOverlap,
    wrapText,
  };
});
