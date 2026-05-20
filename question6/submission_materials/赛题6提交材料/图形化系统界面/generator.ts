// @ts-nocheck
const { createFlowLayout, findLayoutIssues } = require("./layout-engine.ts");

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AutoDiagramGenerator = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const WIDTH = 1024;
  const HEIGHT = 768;

  const PALETTE = {
    ink: "#172033",
    muted: "#5D697A",
    line: "#64748B",
    blue: "#2563EB",
    teal: "#0F766E",
    amber: "#B7791F",
    rose: "#BE3A57",
    green: "#15803D",
    purple: "#6D5BD0",
    bg: "#F6F8FB",
    panel: "#FFFFFF",
    blueSoft: "#EAF2FF",
    tealSoft: "#E7F7F4",
    amberSoft: "#FFF4D8",
    roseSoft: "#FDECEF",
    greenSoft: "#EAF7EE",
    purpleSoft: "#F0EEFF",
    graySoft: "#EEF2F7",
  };

  function escapeXml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function normalizeText(text) {
    return String(text || "")
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function displayWidth(text) {
    let width = 0;
    for (const ch of String(text)) {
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

  function wrapText(text, maxWidth, maxLines = 3) {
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
    if (!lines.length) return [""];
    if (lines.length === maxLines) {
      const last = lines[maxLines - 1];
      if (displayWidth(last) > maxWidth - 2) lines[maxLines - 1] = last.slice(0, Math.max(1, last.length - 1)) + "...";
    }
    return lines;
  }

  function textBlock(x, y, text, options = {}) {
    const {
      id,
      className = "",
      fill = PALETTE.ink,
      size = 18,
      weight = 500,
      anchor = "middle",
      maxWidth = 20,
      maxLines = 3,
      lineHeight = Math.round(size * 1.25),
    } = options;
    const lines = wrapText(text, maxWidth, maxLines);
    const attrs = [
      id ? `id="${escapeXml(id)}"` : "",
      className ? `class="${escapeXml(className)}"` : "",
      `x="${x}"`,
      `y="${y}"`,
      `font-size="${size}"`,
      `font-weight="${weight}"`,
      `fill="${fill}"`,
      `text-anchor="${anchor}"`,
    ]
      .filter(Boolean)
      .join(" ");
    const tspans = lines
      .map((line, index) => `<tspan x="${x}" dy="${index === 0 ? 0 : lineHeight}">${escapeXml(line)}</tspan>`)
      .join("");
    return `<text ${attrs}>${tspans}</text>`;
  }

  function rect(id, x, y, w, h, options = {}) {
    const {
      fill = PALETTE.panel,
      stroke = PALETTE.line,
      strokeWidth = 1.5,
      radius = 8,
      opacity = 1,
      dash = "",
    } = options;
    return `<rect id="${escapeXml(id)}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" opacity="${opacity}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
  }

  function box(id, x, y, w, h, title, subtitle, options = {}) {
    const stroke = options.stroke || PALETTE.blue;
    const fill = options.fill || PALETTE.blueSoft;
    const titleSize = options.titleSize || 17;
    const bodySize = options.bodySize || 12;
    const hasSubtitle = Boolean(subtitle);
    const titleY = hasSubtitle ? y + Math.max(titleSize + 6, Math.min(28, Math.round(h * 0.42))) : y + h / 2 + titleSize / 3;
    const maxTitle = Math.max(8, Math.floor(w / (titleSize * 0.45)));
    const maxBody = Math.max(8, Math.floor(w / (bodySize * 0.45)));
    const bodyLines = hasSubtitle ? wrapText(subtitle, maxBody, options.bodyMaxLines || 2) : [];
    const bodyLineHeight = bodySize + 4;
    const subtitleY = hasSubtitle ? y + h - 12 - Math.max(0, bodyLines.length - 1) * bodyLineHeight : 0;
    return [
      `<g id="${escapeXml(id)}">`,
      rect(`${id}-shape`, x, y, w, h, { fill, stroke, strokeWidth: options.strokeWidth || 1.6, radius: options.radius ?? 8, dash: options.dash || "" }),
      textBlock(x + w / 2, titleY, title, {
        fill: options.titleFill || PALETTE.ink,
        size: titleSize,
        weight: options.weight || 700,
        maxWidth: maxTitle,
        maxLines: options.titleMaxLines || 1,
        lineHeight: titleSize + 3,
      }),
      subtitle
        ? textBlock(x + w / 2, subtitleY, subtitle, {
            fill: options.bodyFill || PALETTE.muted,
            size: bodySize,
            weight: 500,
            maxWidth: maxBody,
            maxLines: options.bodyMaxLines || 2,
            lineHeight: bodyLineHeight,
          })
        : "",
      `</g>`,
    ].join("");
  }

  function arrow(id, x1, y1, x2, y2, options = {}) {
    const color = options.color || PALETTE.line;
    const dash = options.dash ? ` stroke-dasharray="${options.dash}"` : "";
    const marker = options.marker || "arrow";
    const width = options.width || 2.2;
    const label = options.label
      ? textBlock((x1 + x2) / 2, (y1 + y2) / 2 - 8, options.label, {
          fill: color,
          size: options.labelSize || 12,
          weight: 700,
          maxWidth: 18,
          maxLines: 1,
        })
      : "";
    return `<g id="${escapeXml(id)}"><path d="M ${x1} ${y1} L ${x2} ${y2}" fill="none" stroke="${color}" stroke-width="${width}"${dash} marker-end="url(#${marker})"/>${label}</g>`;
  }

  function curve(id, d, options = {}) {
    const color = options.color || PALETTE.line;
    const dash = options.dash ? ` stroke-dasharray="${options.dash}"` : "";
    const marker = options.marker || "arrow";
    return `<path id="${escapeXml(id)}" d="${d}" fill="none" stroke="${color}" stroke-width="${options.width || 2.4}"${dash} marker-end="url(#${marker})"/>`;
  }

  function chip(id, x, y, text, options = {}) {
    const w = options.width || Math.max(82, Math.min(180, displayWidth(text) * 7 + 28));
    const h = options.height || 30;
    return [
      `<g id="${escapeXml(id)}">`,
      rect(`${id}-shape`, x, y, w, h, {
        fill: options.fill || PALETTE.graySoft,
        stroke: options.stroke || "#CBD5E1",
        strokeWidth: 1.2,
        radius: 6,
      }),
      textBlock(x + w / 2, y + 20, text, {
        fill: options.fillText || PALETTE.ink,
        size: options.size || 12,
        weight: 700,
        maxWidth: Math.floor(w / 6),
        maxLines: 1,
      }),
      `</g>`,
    ].join("");
  }

  function baseSvg(title, desc, body, size = {}) {
    const width = size.width || WIDTH;
    const height = size.height || HEIGHT;
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img">`,
      `<title>${escapeXml(title)}</title>`,
      `<desc>${escapeXml(desc)}</desc>`,
      `<defs>`,
      `<marker id="arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${PALETTE.line}"/></marker>`,
      `<marker id="arrow-blue" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${PALETTE.blue}"/></marker>`,
      `<marker id="arrow-teal" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${PALETTE.teal}"/></marker>`,
      `<marker id="arrow-amber" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${PALETTE.amber}"/></marker>`,
      `<marker id="arrow-rose" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${PALETTE.rose}"/></marker>`,
      `<style>`,
      `text{font-family:"Microsoft YaHei","Noto Sans CJK SC","Segoe UI",Arial,sans-serif;letter-spacing:0}`,
      `.small{font-size:12px}`,
      `</style>`,
      `</defs>`,
      `<rect id="canvas-background" x="0" y="0" width="${width}" height="${height}" fill="${PALETTE.bg}"/>`,
      body,
      `</svg>`,
    ].join("");
  }

  function hasAny(text, words) {
    const lower = text.toLowerCase();
    return words.some((word) => lower.includes(String(word).toLowerCase()));
  }

  function scoreType(text) {
    const scores = {
      architecture: 0,
      loop: 0,
      comparison: 0,
      research_pipeline: 0,
      generic: 1,
    };
    const lower = text.toLowerCase();
    const add = (type, words, value) => {
      for (const word of words) {
        if (lower.includes(String(word).toLowerCase())) scores[type] += value;
      }
    };
    add("architecture", ["架构", "网络", "核心网", "边缘", "mec", "upf", "gnodeb", "enodeb"], 4);
    add("architecture", ["系统", "模块", "平台"], 1);
    add("loop", ["ooda", "循环", "反馈", "观察", "认知", "决策", "行动", "hypothesis", "test"], 4);
    add("comparison", ["对比", "vs", "瀑布", "敏捷", "迭代", "waterfall", "iterative", "agile"], 5);
    add("research_pipeline", ["graph", "gnn", "nas", "robust", "search", "metric", "supernet", "architecture search", "message-passing"], 4);
    const [winner, score] = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
    return winner === "generic" || score < 4 ? "generic" : winner;
  }

  function firstUsefulLine(text) {
    const line = text
      .split(/\n/)
      .map((item) => item.trim())
      .find((item) => item && item.length < 90 && !/^[\\/%]/.test(item));
    return line || "企业示意图";
  }

  function stripRequestShell(text) {
    return String(text || "")
      .replace(/\s+/g, "")
      .replace(/[。.!！?？]+$/g, "")
      .replace(/^(?:随便|顺便|麻烦)?(?:给我|请|帮我|帮忙|麻烦|麻烦你|请你|我想要|我需要|我要|想看|想看一下|看一下|能不能|可不可以)?(?:生成|画|制作|创建|输出|做|搞|设计|绘制)?(?:一套|一个|一张|一份|一下|个)?/, "")
      .replace(/^(?:关于|有关)/, "")
      .replace(/(?:的)?(?:流程图|流程框架图|框架图|示意图|流程|图)$/, "");
  }

  function cleanTopic(value) {
    return String(value || "")
      .replace(/^(?:一套|一个|一张|一份|关于|有关|从)/, "")
      .replace(/^(?:随便|顺便|麻烦)?(?:给我|请|帮我|帮忙|麻烦|麻烦你|请你|我想要|我需要|我要|想看|想看一下|看一下|能不能|可不可以)(?:一套|一个|一张|一份|一下|个)?/, "")
      .replace(/(?:的)?(?:流程图|流程框架图|框架图|示意图|流程|图)$/, "")
      .replace(/的$/, "")
      .trim();
  }

  function extractRequestedTopic(text) {
    const compact = String(text || "")
      .replace(/\s+/g, "")
      .replace(/[。.!！?？]+$/g, "");
    const patterns = [
      /^(?:随便|顺便|麻烦)?(?:给我|请|帮我|帮忙|麻烦|麻烦你|请你|我想要|我需要|我要|想看|想看一下|看一下|能不能|可不可以)?(?:生成|画|制作|创建|输出|做|搞|设计|绘制)(?:一套|一个|一张|一份|一下|个)?(.{2,42}?)(?:的)?(?:流程图|流程框架图|框架图|示意图|流程|图)$/i,
      /^(.{2,42}?)(?:的)?(?:流程图|流程框架图|框架图|示意图|流程)$/i,
    ];
    for (const pattern of patterns) {
      const match = compact.match(pattern);
      if (!match) continue;
      let topic = cleanTopic(stripRequestShell(match[1]));
      if (/从.{1,40}(到|至).{1,40}/.test(topic)) {
        topic = cleanTopic(topic.split("从")[0]);
      }
      if (topic && topic.length <= 24 && !/[、,，]/.test(topic) && !/(输入|文本|结构规划|图形渲染|结果导出)/.test(topic)) return topic;
    }
    const stripped = stripRequestShell(compact);
    if (/从/.test(stripped)) {
      const beforeFrom = cleanTopic(stripped.split("从")[0]);
      if (beforeFrom && beforeFrom.length >= 2 && beforeFrom.length <= 24) return beforeFrom;
    }
    const direct = cleanTopic(stripped);
    if (direct && direct.length >= 2 && direct.length <= 24 && !/(输入|文本|结构规划|图形渲染|结果导出)/.test(direct)) {
      return direct;
    }
    return "";
  }

  function pickTitle(text, type, requestedTopic = "", template = null) {
    if (hasAny(text, ["5G", "MEC", "核心网"])) return "5G核心网与MEC融合架构";
    if (hasAny(text, ["OODA", "观察", "遗传背景", "文化传统"])) return "OODA动态决策循环";
    if (hasAny(text, ["Robust Graph Neural Architecture Search", "robust", "supernet"])) return "Robust Graph Neural Architecture Search";
    if (hasAny(text, ["瀑布", "敏捷", "迭代"])) return "瀑布式与敏捷迭代模型对比";
    if (template?.title) return template.title;
    if (requestedTopic) return `${requestedTopic}流程图`;
    const line = firstUsefulLine(text);
    if (line.length <= 36) return line;
    const names = {
      architecture: "企业系统架构示意图",
      loop: "动态反馈闭环示意图",
      comparison: "方案对比示意图",
      research_pipeline: "科研方法流程示意图",
      generic: "企业流程结构示意图",
    };
    return names[type] || "企业示意图";
  }

  const topicFlowTemplates = [
    {
      keywords: ["足球", "soccer", "football"],
      title: "足球运动流程图",
      terms: ["场地与装备检查", "热身训练", "分队与站位", "开球", "传接配合", "进攻组织", "射门得分", "防守回撤", "赛后拉伸复盘"],
    },
    {
      keywords: ["篮球", "basketball"],
      title: "篮球运动流程图",
      terms: ["场地与装备检查", "热身训练", "分队站位", "跳球开局", "运球推进", "传切配合", "投篮得分", "防守回合", "赛后复盘"],
    },
    {
      keywords: ["跑步", "长跑", "马拉松", "running"],
      title: "跑步训练流程图",
      terms: ["装备检查", "动态热身", "配速启动", "稳定巡航", "补水补给", "冲刺收尾", "拉伸放松", "数据复盘"],
    },
    {
      keywords: ["运动", "训练", "健身"],
      title: "运动训练流程图",
      terms: ["目标确认", "装备检查", "热身激活", "专项训练", "强度监控", "放松拉伸", "训练记录", "复盘优化"],
    },
    {
      keywords: ["咖啡", "奶茶", "餐饮", "点单", "出餐"],
      title: "咖啡店点单出餐流程图",
      terms: ["顾客点单", "收银确认", "制作排队", "饮品制作", "出餐叫号", "顾客取餐", "服务反馈"],
    },
    {
      keywords: ["医院", "挂号", "就诊", "问诊", "门诊"],
      title: "医院挂号就诊流程图",
      terms: ["选择科室", "预约挂号", "签到取号", "候诊叫号", "医生问诊", "检查缴费", "取药治疗", "复诊随访"],
    },
    {
      keywords: ["请假", "销假", "学生请假"],
      title: "学生请假审批流程图",
      terms: ["填写请假申请", "提交证明材料", "班主任审核", "院系审批", "教务备案", "通知审批结果", "返校销假归档"],
    },
    {
      keywords: ["贷款", "放款", "风控", "还款", "授信"],
      title: "贷款申请流程图",
      terms: ["提交贷款申请", "资料核验", "风控审核", "授信审批", "合同签署", "放款到账", "还款管理"],
    },
    {
      keywords: ["商城", "电商", "购物", "下单", "发货", "订单"],
      title: "线上商城流程图",
      terms: ["浏览选品", "提交订单", "支付确认", "商家备货", "物流发货", "收货确认", "售后评价"],
    },
    {
      keywords: ["招聘", "面试", "入职", "候选人"],
      title: "招聘入职流程图",
      terms: ["发布岗位", "简历筛选", "初试沟通", "复试评估", "录用审批", "发放 Offer", "入职办理", "试用跟进"],
    },
    {
      keywords: ["软件开发", "研发", "上线", "需求评审", "测试发布"],
      title: "软件开发流程图",
      terms: ["需求收集", "需求评审", "方案设计", "开发实现", "联调测试", "验收发布", "监控复盘"],
    },
    {
      keywords: ["物流", "快递", "仓储", "配送"],
      title: "物流配送流程图",
      terms: ["订单接收", "仓库拣货", "打包复核", "出库交接", "运输配送", "签收确认", "异常处理"],
    },
    {
      keywords: ["垃圾分类", "分类投放", "社区垃圾", "投放"],
      title: "社区垃圾分类投放流程图",
      terms: ["垃圾识别", "分类投放", "桶点检查", "误投提醒", "满溢上报", "清运交接", "数据复盘"],
    },
  ];

  function matchTopicTemplate(topic, text) {
    const source = `${topic} ${text}`.toLowerCase();
    for (const template of topicFlowTemplates) {
      if (template.keywords.some((keyword) => source.includes(String(keyword).toLowerCase()))) {
        return template;
      }
    }
    return null;
  }

  function inferTopicTerms(topic, text) {
    const template = matchTopicTemplate(topic, text);
    if (template) return template.terms;
    if (!topic) return [];
    return [
      `${topic}目标确认`,
      `${topic}信息收集`,
      `${topic}方案规划`,
      `${topic}执行推进`,
      `${topic}过程检查`,
      `${topic}结果确认`,
      `${topic}复盘优化`,
    ];
  }

  function unique(values) {
    const out = [];
    const seen = new Set();
    for (const raw of values) {
      const value = String(raw || "").trim();
      if (!value || value.length > 32 || seen.has(value.toLowerCase())) continue;
      seen.add(value.toLowerCase());
      out.push(value);
    }
    return out;
  }

  function extractAcronyms(text) {
    return unique(text.match(/\b[A-Z][A-Z0-9/\-]{1,10}\b/g) || []);
  }

  function cleanTerm(value) {
    return String(value || "")
      .replace(/(?:流程图|流程框架图|框架图|示意图|流程|图)$/g, "")
      .replace(/^(?:从|先|再|然后|之后|随后|最后|最终|并且|并|以及|和|与)/g, "")
      .replace(/^(?:随便|顺便|麻烦)?(?:给我|请|帮我|帮忙|麻烦|麻烦你|我需要|我想要|我要|想看|想看一下|看一下|做|搞|画|生成|制作|创建|绘制)(?:一个|一套|一张|一份|个)?/g, "")
      .replace(/[。；;，,、\s]+$/g, "")
      .replace(/^[。；;，,、\s]+/g, "")
      .replace(/模块|组件|阶段|节点/g, "")
      .trim();
  }

  function canonicalTerm(value) {
    return cleanTerm(value)
      .replace(/[^\p{L}\p{N}]+/gu, "")
      .toLowerCase();
  }

  function findInferredTerms(terms, explicitTerms, text) {
    const explicitSet = new Set(explicitTerms.map(canonicalTerm).filter(Boolean));
    const canonicalText = canonicalTerm(text);
    return unique(
      terms.filter((term) => {
        const key = canonicalTerm(term);
        return key && !explicitSet.has(key) && !canonicalText.includes(key);
      })
    );
  }

  function splitFlowTerms(value) {
    return unique(
      String(value || "")
        .replace(/以及/g, "、")
        .replace(/然后/g, "、")
        .replace(/随后/g, "、")
        .replace(/之后/g, "、")
        .replace(/最后/g, "、")
        .replace(/最终/g, "、")
        .replace(/先/g, "")
        .replace(/再/g, "、")
        .replace(/到/g, "、")
        .replace(/至/g, "、")
        .replace(/和/g, "、")
        .replace(/与/g, "、")
        .split(/[、,，>→\-]/)
        .map(cleanTerm)
        .filter((item) => item.length >= 2)
    );
  }

  function extractChineseTerms(text) {
    const terms = [];
    const patterns = [
      /包含([^。；;\n]+)/g,
      /包括([^。；;\n]+)/g,
      /由([^。；;\n]+?)构成/g,
      /经历([^。；;\n]+)/g,
      /依次经历([^。；;\n]+)/g,
      /核心迭代阶段[^，。]*如([^。；;\n]+)/g,
      /流程为([^。；;\n]+)/g,
      /步骤为([^。；;\n]+)/g,
    ];
    for (const pattern of patterns) {
      let match;
      while ((match = pattern.exec(text))) {
        terms.push(...splitFlowTerms(match[1]));
      }
    }
    const fromMatch = String(text || "").match(/从([^。；;\n]+?)(?:的)?(?:流程图|流程框架图|框架图|示意图|流程|图|$)/);
    if (fromMatch) {
      terms.push(...splitFlowTerms(fromMatch[1]));
    }
    const sequenceMatch = String(text || "").match(/(?:先|首先)([^。；;\n]+)/);
    if (sequenceMatch) {
      terms.push(...splitFlowTerms(sequenceMatch[1]));
    }
    return unique(terms.filter((item) => item.length >= 2));
  }

  function analyzeText(input) {
    const text = normalizeText(input);
    const type = scoreType(text);
    const requestedTopic = extractRequestedTopic(text);
    const extractedTerms = extractChineseTerms(text);
    const template = type === "generic" ? matchTopicTemplate(requestedTopic, text) : null;
    const topicTerms = type === "generic" && extractedTerms.length < 3 ? inferTopicTerms(requestedTopic, text) : [];
    const title = pickTitle(text, type, requestedTopic, template);
    const acronyms = extractAcronyms(text);
    const terms = topicTerms.length ? topicTerms : extractedTerms;
    const strictMode = type === "generic" && extractedTerms.length >= 3 && !topicTerms.length;
    const inferredTerms = topicTerms.length ? findInferredTerms(topicTerms, extractedTerms, text) : [];
    const flowMode = type === "generic" && (requestedTopic || template || terms.length >= 3) ? "domain" : "document";
    return {
      text,
      type,
      title,
      acronyms,
      terms,
      strictMode,
      inferredTerms,
      inferenceWarning: inferredTerms.length ? `推断/非原文明确给出：${inferredTerms.slice(0, 6).join("、")}` : "",
      requestedTopic,
      flowMode,
      createdAt: new Date().toISOString(),
    };
  }

  function renderArchitecture(model) {
    const body = [];
    body.push(textBlock(512, 42, model.title, { size: 27, weight: 800, maxWidth: 38, maxLines: 1 }));
    body.push(textBlock(512, 70, "文本理解 → 结构规划 → 可编辑SVG生成", { size: 13, fill: PALETTE.muted, weight: 700, maxWidth: 42, maxLines: 1 }));

    body.push(rect("layer-core", 64, 96, 896, 144, { fill: PALETTE.blueSoft, stroke: "#9DB9F5", strokeWidth: 1.6, radius: 8 }));
    body.push(textBlock(102, 124, "核心网控制面", { size: 16, weight: 800, fill: PALETTE.blue, anchor: "start", maxWidth: 16, maxLines: 1 }));
    const core = ["AUSF", "PCF", "NEF", "AMF", "SMF"];
    core.forEach((item, index) => body.push(box(`core-${item}`, 170 + index * 145, 126, 112, 62, item, coreSubtitle(item), { fill: "#FFFFFF", stroke: PALETTE.blue, titleSize: 17, bodySize: 11 })));
    body.push(rect("sba-bus", 162, 202, 740, 18, { fill: "#D8E7FF", stroke: PALETTE.blue, radius: 4 }));
    body.push(textBlock(532, 216, "SBA 服务化架构总线：信令交互 / 策略协同 / 能力开放", { size: 13, fill: PALETTE.blue, weight: 800, maxWidth: 58, maxLines: 1 }));

    body.push(rect("layer-access", 64, 265, 896, 145, { fill: PALETTE.tealSoft, stroke: "#8FD5C8", strokeWidth: 1.6, radius: 8 }));
    body.push(textBlock(102, 293, "接入与终端层", { size: 16, weight: 800, fill: PALETTE.teal, anchor: "start", maxWidth: 16, maxLines: 1 }));
    body.push(box("ue", 98, 323, 105, 54, "UE", "用户终端", { fill: "#FFFFFF", stroke: PALETTE.teal }));
    body.push(box("gnodeb", 265, 300, 135, 72, "gNodeB", "5G基站", { fill: "#FFFFFF", stroke: PALETTE.teal }));
    body.push(box("enodeb", 265, 380, 135, 54, "eNodeB", "4G基站", { fill: "#FFFFFF", stroke: PALETTE.teal, titleSize: 16 }));
    body.push(box("cu", 465, 300, 118, 54, "CU", "集中单元", { fill: PALETTE.graySoft, stroke: PALETTE.line }));
    body.push(box("du", 465, 374, 118, 54, "DU", "分布单元", { fill: PALETTE.graySoft, stroke: PALETTE.line }));
    body.push(box("mep-access", 650, 323, 190, 72, "MEP", "多接入边缘平台下沉至接入侧", { fill: "#FFFFFF", stroke: PALETTE.teal, titleSize: 17, bodySize: 11 }));
    body.push(arrow("ue-to-ran", 203, 350, 265, 337, { color: PALETTE.teal, marker: "arrow-teal" }));
    body.push(arrow("ran-to-cu", 400, 337, 465, 327, { color: PALETTE.teal, marker: "arrow-teal" }));
    body.push(arrow("ran-to-du", 400, 405, 465, 401, { color: PALETTE.teal, marker: "arrow-teal" }));
    body.push(arrow("du-to-mep", 583, 401, 650, 370, { color: PALETTE.teal, marker: "arrow-teal" }));

    body.push(rect("layer-user-edge", 64, 448, 896, 202, { fill: PALETTE.amberSoft, stroke: "#E5C77A", strokeWidth: 1.6, radius: 8 }));
    body.push(textBlock(102, 476, "用户面与边缘计算层", { size: 16, weight: 800, fill: PALETTE.amber, anchor: "start", maxWidth: 22, maxLines: 1 }));
    body.push(box("upf", 120, 515, 130, 70, "UPF", "用户面转发枢纽", { fill: "#FFFFFF", stroke: PALETTE.amber }));
    body.push(box("spgw", 300, 492, 128, 55, "S/P-GW", "4G网关", { fill: "#FFFFFF", stroke: PALETTE.amber, titleSize: 16 }));
    body.push(box("mme", 300, 570, 128, 55, "MME", "移动性管理", { fill: "#FFFFFF", stroke: PALETTE.amber, titleSize: 16 }));
    body.push(`<g id="mec-function">`);
    body.push(rect("mec-function-shape", 500, 485, 300, 135, { fill: "#FFFFFF", stroke: PALETTE.rose, strokeWidth: 1.6, radius: 8 }));
    body.push(textBlock(650, 516, "MEC Function", { size: 19, weight: 800, fill: PALETTE.ink, maxWidth: 24, maxLines: 1 }));
    body.push(textBlock(650, 537, "边缘应用与能力组件", { size: 11, weight: 700, fill: PALETTE.muted, maxWidth: 24, maxLines: 1 }));
    ["AF", "M&O", "MEP", "APP", "LDNS"].forEach((item, index) => {
      body.push(chip(`mec-${item.replace(/[^A-Za-z0-9]/g, "")}`, 524 + (index % 3) * 84, 552 + Math.floor(index / 3) * 34, item, { fill: index % 2 ? PALETTE.roseSoft : PALETTE.purpleSoft, stroke: "#D6CBDD", width: 72, height: 28 }));
    });
    body.push(`</g>`);
    body.push(box("dn", 850, 520, 88, 64, "DN", "数据网络", { fill: "#FFFFFF", stroke: PALETTE.green, titleSize: 18 }));
    body.push(curve("upf-to-dn", "M 250 550 C 350 642 744 642 850 552", { color: PALETTE.amber, marker: "arrow-amber", width: 3 }));
    body.push(textBlock(642, 646, "用户数据流", { size: 13, weight: 800, fill: PALETTE.amber, maxWidth: 16, maxLines: 1 }));
    body.push(curve("nef-to-mec", "M 720 188 C 810 260 820 400 770 485", { color: PALETTE.rose, marker: "arrow-rose", dash: "8 6", width: 2.6 }));
    body.push(textBlock(825, 348, "NEF能力开放", { size: 13, weight: 800, fill: PALETTE.rose, maxWidth: 14, maxLines: 1 }));
    body.push(curve("control-to-upf", "M 600 220 C 535 305 390 430 250 515", { color: PALETTE.blue, marker: "arrow-blue", dash: "7 6", width: 2.4 }));

    body.push(rect("cloud-network-edge-end", 64, 680, 896, 42, { fill: "#FFFFFF", stroke: "#CBD5E1", radius: 6 }));
    ["云", "网", "边", "端"].forEach((item, index) => {
      const x = 170 + index * 230;
      body.push(textBlock(x, 708, item, { size: 20, weight: 900, fill: [PALETTE.blue, PALETTE.teal, PALETTE.rose, PALETTE.amber][index], maxWidth: 4, maxLines: 1 }));
      if (index < 3) body.push(arrow(`cloud-chain-${index}`, x + 40, 701, x + 185, 701, { color: PALETTE.line }));
    });

    return baseSvg(model.title, "5G核心网控制面、接入网、用户面与MEC边缘计算的分层融合架构。", `<g id="diagram-architecture">${body.join("")}</g>`);
  }

  function coreSubtitle(item) {
    return {
      AUSF: "认证服务",
      PCF: "策略控制",
      NEF: "能力开放",
      AMF: "接入移动性",
      SMF: "会话管理",
    }[item];
  }

  function renderLoop(model) {
    const body = [];
    body.push(textBlock(512, 42, model.title, { size: 28, weight: 800, maxWidth: 34, maxLines: 1 }));
    body.push(textBlock(512, 70, "多维认知重构 → 战略假设 → 行动测试 → 环境反馈", { size: 13, fill: PALETTE.muted, weight: 700, maxWidth: 48, maxLines: 1 }));

    body.push(rect("loop-stage-band", 64, 104, 896, 540, { fill: "#FFFFFF", stroke: "#D7DEE9", strokeWidth: 1.5, radius: 8 }));
    body.push(box("observe", 96, 310, 150, 88, "观察", "Observations\n外部环境扫描", { fill: PALETTE.blueSoft, stroke: PALETTE.blue, titleSize: 22, bodySize: 12 }));
    body.push(box("decision", 755, 230, 160, 82, "决策（假设）", "Decision (hypothesis)", { fill: PALETTE.amberSoft, stroke: PALETTE.amber, titleSize: 20, bodySize: 12 }));
    body.push(box("action", 755, 420, 160, 82, "行动（测试）", "Action (test)", { fill: PALETTE.roseSoft, stroke: PALETTE.rose, titleSize: 20, bodySize: 12 }));
    body.push(rect("orientation", 320, 150, 350, 390, { fill: PALETTE.tealSoft, stroke: PALETTE.teal, strokeWidth: 2.2, radius: 8 }));
    body.push(textBlock(495, 187, "认知处理", { size: 24, weight: 900, fill: PALETTE.teal, maxWidth: 16, maxLines: 1 }));
    body.push(textBlock(495, 212, "Orientation：信息过滤、意义建构与综合判断", { size: 12, weight: 700, fill: PALETTE.muted, maxWidth: 34, maxLines: 1 }));

    const factors = [
      ["genetic", 352, 245, "遗传背景", "Genetic heritage"],
      ["culture", 500, 245, "文化传统", "Cultural traditions"],
      ["experience", 352, 330, "过往经验", "Previous experiences"],
      ["newinfo", 500, 330, "新信息", "New information"],
      ["analysis", 425, 430, "分析与综合", "Analysis & synthesis"],
    ];
    factors.forEach(([id, x, y, title, sub], index) => {
      body.push(box(id, x, y, 130, 62, title, sub, { fill: index === 4 ? "#FFFFFF" : PALETTE.greenSoft, stroke: index === 4 ? PALETTE.purple : PALETTE.green, titleSize: 16, bodySize: 10 }));
    });
    body.push(curve("factor-links-1", "M 417 276 C 465 300 510 300 565 276", { color: PALETTE.green, marker: "arrow-teal", dash: "5 5", width: 1.8 }));
    body.push(curve("factor-links-2", "M 417 361 C 460 410 510 410 565 361", { color: PALETTE.green, marker: "arrow-teal", dash: "5 5", width: 1.8 }));
    body.push(curve("factor-links-3", "M 495 307 C 450 350 450 398 490 430", { color: PALETTE.purple, marker: "arrow", dash: "5 5", width: 1.8 }));

    body.push(arrow("observe-to-orient", 246, 354, 320, 354, { color: PALETTE.blue, marker: "arrow-blue", width: 3 }));
    body.push(arrow("orient-to-decision", 670, 280, 755, 270, { color: PALETTE.amber, marker: "arrow-amber", width: 3 }));
    body.push(arrow("decision-to-action", 835, 312, 835, 420, { color: PALETTE.rose, marker: "arrow-rose", width: 3 }));
    body.push(curve("action-feedback", "M 755 462 C 585 652 285 640 171 398", { color: PALETTE.purple, marker: "arrow", dash: "9 6", width: 3 }));
    body.push(textBlock(515, 646, "反馈：行动结果回到观察与认知处理，形成持续演化闭环", { size: 14, weight: 800, fill: PALETTE.purple, maxWidth: 48, maxLines: 1 }));
    body.push(chip("input-layer", 110, 122, "信息输入层", { fill: PALETTE.blueSoft, stroke: "#BBD2FF", width: 118 }));
    body.push(chip("cognition-layer", 440, 112, "认知加工层", { fill: PALETTE.tealSoft, stroke: "#9CDCCF", width: 118 }));
    body.push(chip("output-layer", 772, 122, "行动输出层", { fill: PALETTE.roseSoft, stroke: "#F2B8C6", width: 118 }));
    return baseSvg(model.title, "OODA模型展示观察、认知处理、决策假设、行动测试和反馈闭环。", `<g id="diagram-loop">${body.join("")}</g>`);
  }

  function renderComparison(model) {
    const body = [];
    body.push(textBlock(512, 42, model.title, { size: 27, weight: 800, maxWidth: 36, maxLines: 1 }));
    body.push(textBlock(512, 70, "线性阶段推进 vs 循环迭代反馈", { size: 14, fill: PALETTE.muted, weight: 800, maxWidth: 34, maxLines: 1 }));
    body.push(rect("waterfall-panel", 54, 105, 430, 560, { fill: PALETTE.blueSoft, stroke: "#9DB9F5", strokeWidth: 1.6, radius: 8 }));
    body.push(rect("iterative-panel", 540, 105, 430, 560, { fill: PALETTE.greenSoft, stroke: "#99D3AB", strokeWidth: 1.6, radius: 8 }));
    body.push(textBlock(269, 145, "瀑布式项目管理模型", { size: 23, weight: 900, fill: PALETTE.blue, maxWidth: 24, maxLines: 1 }));
    body.push(textBlock(755, 145, "敏捷迭代生命周期", { size: 23, weight: 900, fill: PALETTE.green, maxWidth: 24, maxLines: 1 }));

    const waterfall = ["需求分析", "系统设计", "开发实现", "测试验证", "运行与维护"];
    waterfall.forEach((step, index) => {
      const x = 95 + index * 47;
      const y = 185 + index * 80;
      body.push(box(`waterfall-${index}`, x, y, 245, 54, step, index === 0 ? "阶段封闭，完成后进入下一步" : "", { fill: "#FFFFFF", stroke: PALETTE.blue, titleSize: 18, bodySize: 10 }));
      if (index < waterfall.length - 1) {
        body.push(arrow(`waterfall-arrow-${index}`, x + 122, y + 54, x + 169, y + 80, { color: PALETTE.blue, marker: "arrow-blue", width: 2.7 }));
      }
    });
    body.push(textBlock(269, 620, "适合需求明确、变更风险低的稳态项目", { size: 13, fill: PALETTE.muted, weight: 700, maxWidth: 34, maxLines: 1 }));

    const cx = 755;
    const cy = 372;
    const radius = 158;
    const agile = [
      ["规划", -90],
      ["需求", -35],
      ["分析与设计", 25],
      ["开发", 88],
      ["测试", 148],
      ["评估", 212],
    ];
    body.push(box("initial-planning", 605, 182, 136, 56, "初始规划", "Initial Planning", { fill: "#FFFFFF", stroke: PALETTE.green, titleSize: 17, bodySize: 10 }));
    body.push(arrow("initial-to-cycle", 741, 210, 755, 235, { color: PALETTE.green, marker: "arrow-teal", width: 2.6 }));
    agile.forEach(([step, angle], index) => {
      const rad = (Math.PI / 180) * angle;
      const x = cx + Math.cos(rad) * radius - 58;
      const y = cy + Math.sin(rad) * radius - 26;
      body.push(box(`agile-${index}`, Math.round(x), Math.round(y), 116, 52, step, "", { fill: "#FFFFFF", stroke: PALETTE.green, titleSize: step.length > 3 ? 15 : 18 }));
      const nextAngle = (Math.PI / 180) * agile[(index + 1) % agile.length][1];
      const x1 = cx + Math.cos(rad) * (radius - 55);
      const y1 = cy + Math.sin(rad) * (radius - 55);
      const x2 = cx + Math.cos(nextAngle) * (radius - 55);
      const y2 = cy + Math.sin(nextAngle) * (radius - 55);
      body.push(curve(`agile-arrow-${index}`, `M ${x1.toFixed(0)} ${y1.toFixed(0)} Q ${cx} ${cy} ${x2.toFixed(0)} ${y2.toFixed(0)}`, { color: PALETTE.green, marker: "arrow-teal", width: 2.2 }));
    });
    body.push(box("deployment", 795, 548, 128, 54, "部署", "Deployment", { fill: PALETTE.amberSoft, stroke: PALETTE.amber, titleSize: 18, bodySize: 10 }));
    body.push(arrow("test-to-deploy", 827, 515, 850, 548, { color: PALETTE.amber, marker: "arrow-amber", width: 2.5 }));
    body.push(textBlock(755, 382, "反馈", { size: 22, weight: 900, fill: PALETTE.green, maxWidth: 8, maxLines: 1 }));
    body.push(textBlock(755, 642, "适合不确定性高、需要持续交付和拥抱变化的场景", { size: 13, fill: PALETTE.muted, weight: 700, maxWidth: 44, maxLines: 1 }));
    return baseSvg(model.title, "对比瀑布式线性流程与敏捷迭代反馈闭环。", `<g id="diagram-comparison">${body.join("")}</g>`);
  }

  function renderResearchPipeline(model) {
    const body = [];
    body.push(textBlock(512, 38, model.title, { size: 25, weight: 800, maxWidth: 42, maxLines: 1 }));
    body.push(textBlock(512, 64, "Input & Attack → Robust Search Space → Search with Metric → Robust GNN", { size: 13, fill: PALETTE.muted, weight: 800, maxWidth: 62, maxLines: 1 }));
    const panels = [
      ["stage-input", 44, 98, 205, 565, PALETTE.blueSoft, PALETTE.blue, "① 输入与对抗样本"],
      ["stage-space", 275, 98, 286, 565, PALETTE.tealSoft, PALETTE.teal, "② 鲁棒搜索空间"],
      ["stage-search", 590, 98, 220, 565, PALETTE.amberSoft, PALETTE.amber, "③ 架构搜索与评估"],
      ["stage-output", 835, 98, 145, 565, PALETTE.purpleSoft, PALETTE.purple, "④ 输出与验证"],
    ];
    panels.forEach(([id, x, y, w, h, fill, stroke, title]) => {
      body.push(rect(id, x, y, w, h, { fill, stroke, strokeWidth: 1.7, radius: 8, dash: "7 5" }));
      body.push(textBlock(x + w / 2, y + 34, title, { size: 15, weight: 900, fill: stroke, maxWidth: Math.floor(w / 7), maxLines: 1 }));
    });

    body.push(drawMiniGraph("clean-graph", 128, 205, false));
    body.push(textBlock(146, 282, "Clean Graph", { size: 14, weight: 800, fill: PALETTE.blue, maxWidth: 16, maxLines: 1 }));
    body.push(box("attack-proxy", 90, 340, 120, 62, "Attack Proxy", "random / DICE / Mettack", { fill: "#FFFFFF", stroke: PALETTE.rose, titleSize: 15, bodySize: 10 }));
    body.push(drawMiniGraph("perturbed-graph", 128, 500, true));
    body.push(textBlock(146, 577, "Perturbed Graph", { size: 14, weight: 800, fill: PALETTE.rose, maxWidth: 18, maxLines: 1 }));
    body.push(arrow("clean-to-attack", 146, 290, 146, 340, { color: PALETTE.rose, marker: "arrow-rose", width: 2.6 }));
    body.push(arrow("attack-to-perturbed", 146, 402, 146, 465, { color: PALETTE.rose, marker: "arrow-rose", width: 2.6 }));

    body.push(box("mask", 312, 150, 210, 70, "Graph Structure Mask", "A × M → masked graph", { fill: "#FFFFFF", stroke: PALETTE.teal, titleSize: 16, bodySize: 12 }));
    body.push(box("message-passing", 312, 248, 210, 84, "Message Passing Layer", "Correlation eij / Aggr / Comb", { fill: "#FFFFFF", stroke: PALETTE.teal, titleSize: 17, bodySize: 11 }));
    ["Identity", "LRA", "NFS", "NIE", "VPO"].forEach((item, index) => {
      body.push(chip(`op-${index}`, 305 + (index % 3) * 80, 364 + Math.floor(index / 3) * 38, item, { fill: index % 2 ? PALETTE.graySoft : "#FFFFFF", stroke: "#9CCFC5", width: 70, size: 11 }));
    });
    body.push(box("skip", 315, 468, 100, 58, "Skip", "Id / Zero", { fill: "#FFFFFF", stroke: PALETTE.purple, titleSize: 16, bodySize: 10 }));
    body.push(box("layer-aggregation", 432, 468, 100, 58, "Layer Aggregation", "Concat / Max / LSTM", { fill: "#FFFFFF", stroke: PALETTE.purple, titleSize: 14, bodySize: 9 }));
    body.push(box("supernet", 340, 560, 155, 58, "Supernet", "single-path one-shot", { fill: "#FFFFFF", stroke: PALETTE.teal, titleSize: 17, bodySize: 10 }));
    body.push(arrow("mask-to-message", 417, 220, 417, 248, { color: PALETTE.teal, marker: "arrow-teal" }));
    body.push(arrow("message-to-skip", 370, 332, 365, 468, { color: PALETTE.purple, marker: "arrow", dash: "6 5" }));
    body.push(arrow("message-to-layeragg", 470, 332, 482, 468, { color: PALETTE.purple, marker: "arrow", dash: "6 5" }));
    body.push(arrow("layeragg-to-supernet", 482, 526, 455, 560, { color: PALETTE.teal, marker: "arrow-teal" }));

    body.push(box("evolution", 625, 175, 150, 70, "Evolutionary Search", "crossover / mutation", { fill: "#FFFFFF", stroke: PALETTE.amber, titleSize: 15, bodySize: 10 }));
    body.push(box("metric", 625, 312, 150, 76, "Robustness Metric", "ACCval + λR(α)", { fill: "#FFFFFF", stroke: PALETTE.amber, titleSize: 15, bodySize: 12 }));
    body.push(box("feedback-search", 625, 470, 150, 70, "Search Feedback", "top-k candidates", { fill: "#FFFFFF", stroke: PALETTE.amber, titleSize: 15, bodySize: 10 }));
    body.push(arrow("evolution-to-metric", 700, 245, 700, 312, { color: PALETTE.amber, marker: "arrow-amber", width: 2.6 }));
    body.push(arrow("metric-to-feedback", 700, 388, 700, 470, { color: PALETTE.amber, marker: "arrow-amber", width: 2.6 }));
    body.push(curve("feedback-to-supernet", "M 625 505 C 565 555 545 600 495 590", { color: PALETTE.amber, marker: "arrow-amber", dash: "8 6", width: 2.5 }));

    body.push(box("robust-gnn", 850, 225, 110, 74, "Robust GNN", "final architecture", { fill: "#FFFFFF", stroke: PALETTE.purple, titleSize: 16, bodySize: 10 }));
    body.push(box("validation", 850, 405, 110, 74, "Validation", "accuracy & robustness", { fill: "#FFFFFF", stroke: PALETTE.green, titleSize: 15, bodySize: 10 }));
    body.push(arrow("search-to-output", 775, 350, 850, 260, { color: PALETTE.purple, marker: "arrow", width: 2.8 }));
    body.push(arrow("output-to-validation", 905, 299, 905, 405, { color: PALETTE.green, marker: "arrow-teal", width: 2.6 }));
    body.push(curve("input-to-space", "M 210 500 C 245 480 258 330 312 290", { color: PALETTE.blue, marker: "arrow-blue", width: 2.5 }));
    body.push(curve("space-to-search", "M 495 590 C 555 610 588 535 625 505", { color: PALETTE.teal, marker: "arrow-teal", width: 2.5 }));
    return baseSvg(model.title, "Robust GNN NAS方法图，展示干净图、攻击代理、鲁棒搜索空间、超网络、鲁棒性指标与最终架构。", `<g id="diagram-research-pipeline">${body.join("")}</g>`);
  }

  function drawMiniGraph(id, cx, cy, perturbed) {
    const redEdge = perturbed ? `<line x1="${cx - 35}" y1="${cy + 10}" x2="${cx + 30}" y2="${cy + 36}" stroke="${PALETTE.rose}" stroke-width="2.4"/>` : "";
    return [
      `<g id="${escapeXml(id)}">`,
      `<line x1="${cx - 35}" y1="${cy + 10}" x2="${cx}" y2="${cy - 22}" stroke="${PALETTE.line}" stroke-width="2"/>`,
      `<line x1="${cx}" y1="${cy - 22}" x2="${cx + 42}" y2="${cy + 5}" stroke="${PALETTE.line}" stroke-width="2"/>`,
      `<line x1="${cx}" y1="${cy - 22}" x2="${cx + 30}" y2="${cy + 36}" stroke="${PALETTE.line}" stroke-width="2"/>`,
      redEdge,
      `<circle cx="${cx - 35}" cy="${cy + 10}" r="12" fill="${PALETTE.blue}" stroke="${PALETTE.ink}" stroke-width="1.2"/>`,
      `<circle cx="${cx}" cy="${cy - 22}" r="12" fill="${PALETTE.blue}" stroke="${PALETTE.ink}" stroke-width="1.2"/>`,
      `<circle cx="${cx + 42}" cy="${cy + 5}" r="12" fill="${PALETTE.amber}" stroke="${PALETTE.ink}" stroke-width="1.2"/>`,
      `<circle cx="${cx + 30}" cy="${cy + 36}" r="12" fill="${perturbed ? PALETTE.rose : PALETTE.green}" stroke="${PALETTE.ink}" stroke-width="1.2"/>`,
      `</g>`,
    ].join("");
  }

  function genericVisualDefs() {
    return [
      `<defs>`,
      `<linearGradient id="generic-bg-gradient" x1="0" y1="0" x2="1" y2="1">`,
      `<stop offset="0%" stop-color="#F9FAFB"/>`,
      `<stop offset="48%" stop-color="#EEF6F4"/>`,
      `<stop offset="100%" stop-color="#F7F1E5"/>`,
      `</linearGradient>`,
      `<linearGradient id="generic-panel-gradient" x1="0" y1="0" x2="1" y2="1">`,
      `<stop offset="0%" stop-color="#FFFFFF"/>`,
      `<stop offset="100%" stop-color="#F8FAFC"/>`,
      `</linearGradient>`,
      `<pattern id="generic-grid-pattern" width="32" height="32" patternUnits="userSpaceOnUse">`,
      `<path d="M 32 0 H 0 V 32" fill="none" stroke="#DDE3EA" stroke-width="0.65" opacity="0.34"/>`,
      `</pattern>`,
      `<filter id="generic-node-shadow" x="-18%" y="-24%" width="136%" height="152%">`,
      `<feDropShadow dx="0" dy="9" stdDeviation="8" flood-color="#334155" flood-opacity="0.16"/>`,
      `</filter>`,
      `<filter id="generic-panel-shadow" x="-8%" y="-10%" width="116%" height="125%">`,
      `<feDropShadow dx="0" dy="16" stdDeviation="14" flood-color="#475569" flood-opacity="0.12"/>`,
      `</filter>`,
      `</defs>`,
    ].join("");
  }

  function connectorPathD(x1, y1, x2, y2) {
    const dx = Math.abs(x2 - x1);
    const dy = Math.abs(y2 - y1);
    if (dy < 12) {
      const bend = Math.max(42, Math.round(dx * 0.42));
      return `M ${x1} ${y1} C ${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`;
    }
    const midY = Math.round((y1 + y2) / 2);
    return `M ${x1} ${y1} C ${x1} ${midY} ${x2} ${midY} ${x2} ${y2}`;
  }

  function smoothArrow(id, x1, y1, x2, y2, options = {}) {
    const color = options.color || PALETTE.line;
    const width = options.width || 2.4;
    const d = connectorPathD(x1, y1, x2, y2);
    const marker = options.marker || "arrow";
    const edgeAttrs =
      options.from && options.to
        ? ` data-from="${escapeXml(options.from)}" data-to="${escapeXml(options.to)}"`
        : "";
    return [
      `<path id="${escapeXml(id)}-underlay" class="generic-edge-underlay" data-edge-role="underlay"${edgeAttrs} d="${d}" fill="none" stroke="${color}" stroke-width="${width + 6}" stroke-linecap="round" opacity="0.12"/>`,
      `<path id="${escapeXml(id)}" data-edge-role="visible"${edgeAttrs} d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" marker-end="url(#${marker})"/>`,
    ].join("");
  }

  function flowNode(node, index) {
    const badgeSize = 30;
    const badgeX = node.x + 12;
    const badgeY = node.y + 10;
    const labelX = node.x + node.w / 2;
    const labelY = node.y + node.h / 2 + node.titleSize / 3 + 5;
    return [
      `<g id="${escapeXml(node.id)}" filter="url(#generic-node-shadow)">`,
      rect(`${node.id}-shape`, node.x, node.y, node.w, node.h, {
        fill: node.fill,
        stroke: node.stroke,
        strokeWidth: 1.8,
        radius: 10,
      }),
      `<rect id="${escapeXml(node.id)}-accent" x="${node.x + 1}" y="${node.y + 1}" width="${node.w - 2}" height="7" rx="7" fill="${node.stroke}" opacity="0.2"/>`,
      rect(`generic-step-badge-${index}`, badgeX, badgeY, badgeSize, 24, {
        fill: "#FFFFFF",
        stroke: node.stroke,
        strokeWidth: 1.3,
        radius: 7,
      }),
      textBlock(badgeX + badgeSize / 2, badgeY + 17, String(index + 1).padStart(2, "0"), {
        fill: node.stroke,
        size: 11,
        weight: 900,
        maxWidth: 4,
        maxLines: 1,
      }),
      textBlock(labelX, labelY, node.label, {
        fill: PALETTE.ink,
        size: node.titleSize,
        weight: 800,
        maxWidth: node.maxTextWidth,
        maxLines: 4,
        lineHeight: node.titleSize + 5,
      }),
      `</g>`,
    ].join("");
  }

  function renderGeneric(model) {
    const body = [];
    const layout =
      model.flowLayout ||
      createFlowLayout({
        title: model.title,
        text: model.text,
        terms: model.terms,
      });
    model.flowLayout = layout;
    const issues = findLayoutIssues(layout);
    body.push(genericVisualDefs());
    body.push(`<rect id="generic-bg-layer" x="0" y="0" width="${layout.width}" height="${layout.height}" fill="url(#generic-bg-gradient)"/>`);
    body.push(`<rect id="generic-grid-layer" x="0" y="0" width="${layout.width}" height="${layout.height}" fill="url(#generic-grid-pattern)" opacity="0.62"/>`);
    body.push(`<ellipse id="generic-ambient-a" cx="${Math.round(layout.width * 0.18)}" cy="160" rx="190" ry="92" fill="${PALETTE.tealSoft}" opacity="0.45"/>`);
    body.push(`<ellipse id="generic-ambient-b" cx="${Math.round(layout.width * 0.82)}" cy="${layout.height - 120}" rx="210" ry="110" fill="${PALETTE.amberSoft}" opacity="0.48"/>`);
    body.push(textBlock(layout.width / 2, 42, layout.title, { size: 29, weight: 900, maxWidth: 44, maxLines: 1 }));
    body.push(textBlock(layout.width / 2, 73, layout.subtitle, { size: 13, fill: PALETTE.muted, weight: 800, maxWidth: 64, maxLines: 1 }));
    body.push(rect("generic-title-rule", layout.width / 2 - 72, 86, 144, 4, { fill: PALETTE.teal, stroke: PALETTE.teal, strokeWidth: 0, radius: 3, opacity: 0.55 }));
    body.push(rect("generic-main-panel", 48, 112, layout.width - 96, layout.height - 218, { fill: "url(#generic-panel-gradient)", stroke: "#D7DEE9", strokeWidth: 1.4, radius: 12, opacity: 0.94 }));
    body.push(`<rect id="generic-main-panel-glow" x="58" y="122" width="${layout.width - 116}" height="${layout.height - 238}" rx="10" fill="none" stroke="#FFFFFF" stroke-width="1.4" opacity="0.72" filter="url(#generic-panel-shadow)"/>`);

    const nodeMap = new Map(layout.nodes.map((node) => [node.id, node]));
    layout.edges.forEach((edge, index) => {
      const from = nodeMap.get(edge.from);
      const to = nodeMap.get(edge.to);
      if (!from || !to) return;
      const sameRow = Math.abs(from.y - to.y) < Math.max(from.h, to.h);
      const x1 = sameRow && to.x > from.x ? from.x + from.w : from.x + from.w / 2;
      const y1 = sameRow && to.x > from.x ? from.y + from.h / 2 : from.y + from.h;
      const x2 = sameRow && to.x > from.x ? to.x : to.x + to.w / 2;
      const y2 = sameRow && to.x > from.x ? to.y + to.h / 2 : to.y;
      body.push(
        smoothArrow(`generic-${edge.id || index}`, Math.round(x1), Math.round(y1), Math.round(x2), Math.round(y2), {
          color: PALETTE.line,
          width: 2.5,
          from: edge.from,
          to: edge.to,
        })
      );
    });

    layout.nodes.forEach((node, index) => {
      body.push(flowNode(node, index));
    });

    const bandY = layout.height - 68;
    body.push(rect("generic-quality-shell", 84, bandY, layout.width - 168, 46, { fill: "#F8FAFC", stroke: "#CBD5E1", strokeWidth: 1.2, radius: 9, opacity: 0.92 }));
    body.push(rect("generic-quality-band", 96, bandY + 10, layout.width - 192, 26, { fill: "#FFFFFF", stroke: "#E2E8F0", strokeWidth: 1, radius: 7, opacity: 0.86 }));
    layout.quality.forEach((item, index) => {
      body.push(chip(`quality-${index}`, 114 + index * 145, bandY + 8, item, { width: 112, fill: index % 2 ? PALETTE.tealSoft : PALETTE.blueSoft, stroke: "#CBD5E1" }));
    });
    if (issues.length) {
      body.push(textBlock(layout.width - 92, layout.height - 18, `布局检查：${issues.length}项`, { size: 11, fill: PALETTE.rose, weight: 800, maxWidth: 14, maxLines: 1 }));
    }
    return baseSvg(layout.title, "通用企业流程结构图，按照输入描述生成模块、关系和导出结果。", `<g id="diagram-generic">${body.join("")}</g>`, { width: layout.width, height: layout.height });
  }

  function renderByType(model) {
    if (model.type === "architecture") return renderArchitecture(model);
    if (model.type === "loop") return renderLoop(model);
    if (model.type === "comparison") return renderComparison(model);
    if (model.type === "research_pipeline") return renderResearchPipeline(model);
    return renderGeneric(model);
  }

  function scoreHints(model) {
    const common = ["可编辑SVG矢量输出", "语义结构一致", "模块层级清晰", "箭头和连线规范", "离线可批量生成"];
    const byType = {
      architecture: ["分层架构", "控制流与数据流区分", "核心网元和边缘组件完整"],
      loop: ["动态反馈闭环", "认知处理中枢突出", "决策=假设、行动=测试"],
      comparison: ["左右分区对比", "线性流程与迭代闭环区分", "中文术语明确"],
      research_pipeline: ["四阶段完整", "超网络与鲁棒性指标闭环", "专业英文标注"],
      generic: ["未知样例兜底", "从文本自动抽取阶段", "节点自动避让", "批量生成不中断"],
    };
    return [...(byType[model.type] || []), ...common];
  }

  function generateDiagram(text, options = {}) {
    const model = analyzeText(text);
    if (options.type) model.type = options.type;
    if (options.title) model.title = options.title;
    if (model.type === "generic") {
      model.flowLayout = createFlowLayout({
        title: model.title,
        subtitle:
          model.strictMode
            ? "严格保真模式：仅使用原文明确列出的业务节点"
            : model.inferenceWarning
              ? model.inferenceWarning
              : model.flowMode === "domain"
            ? `按“${model.requestedTopic || model.title}”主题生成领域流程，节点来自本地语义模板`
            : undefined,
        text: model.text,
        terms: model.terms,
        includeMetaEndpoints: model.flowMode !== "domain",
      });
    }
    const svg = renderByType(model);
    return { svg, model, scoreHints: scoreHints(model), artifacts: { flowLayout: model.flowLayout || null } };
  }

  return {
    generateDiagram,
    analyzeText,
    _internal: {
      wrapText,
      scoreType,
      extractChineseTerms,
      extractAcronyms,
      extractRequestedTopic,
      inferTopicTerms,
      matchTopicTemplate,
    },
  };
});
