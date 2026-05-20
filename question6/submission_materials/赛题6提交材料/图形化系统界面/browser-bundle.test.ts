// @ts-nocheck
const assert = require("node:assert");
const childProcess = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const appDir = __dirname;

function assertHomePageShell() {
  const indexHtml = fs.readFileSync(path.join(appDir, "index.html"), "utf8");
  const stylesCss = fs.readFileSync(path.join(appDir, "styles.css"), "utf8");
  const requiredIds = [
    "sampleSelect",
    "fileUploadGroup",
    "fileInput",
    "fileUploadBtn",
    "fileNameLabel",
    "promptInput",
    "generateBtn",
    "generateImageBtn",
    "clearBtn",
    "charCount",
    "runStatus",
    "previewFrame",
    "resultTools",
    "agentMessages",
    "agentInput",
    "agentSendBtn",
    "agentQuickExplain",
    "agentQuickSteps",
    "diagramType",
    "elapsedTime",
    "downloadBtn",
    "downloadPngBtn",
    "downloadPptBtn",
    "scoreHints",
    "imageStatus",
    "imagePreview",
    "downloadImageBtn",
    "imageFocusBtn",
    "zoomOutBtn",
    "zoomInBtn",
    "fitViewBtn",
    "focusViewBtn",
    "editSvgBtn",
    "zoomLevel",
    "inkCanvas",
  ];
  const requiredUiHooks = [
    "ambient",
    "page",
    "workspace",
    "flow",
    "side-pane",
    "masthead",
    "stage",
    "view-tools",
    "pipeline",
    "input-actions",
    "file-upload-card",
    "file-upload-button",
    "file-name-label",
    "result-tools",
    "tool-panel",
    "panel-summary",
  ];

  requiredIds.forEach((id) => {
    assert.ok(indexHtml.includes(`id="${id}"`), `home page should keep #${id}`);
  });
  requiredUiHooks.forEach((className) => {
    assert.ok(indexHtml.includes(className), `home page should include .${className}`);
    assert.ok(stylesCss.includes(`.${className}`), `styles should define .${className}`);
  });
  assert.ok(stylesCss.includes("Cormorant Garamond"), "reference-inspired UI should use an elegant display serif stack");
  assert.ok(stylesCss.includes("grid-template-columns: minmax(300px, 0.78fr) minmax(700px, 1.55fr) minmax(380px, 1.08fr)"), "home page should use the three-pane workspace layout");
  assert.ok(stylesCss.includes("body:not(.has-generated) .result-tools"), "result tools should stay hidden before generation");
  assert.ok(stylesCss.includes("@media (max-width: 430px)"), "mobile layout should include a 390px-class overflow guard");
  assert.ok(stylesCss.includes("max-width: 100svw"), "mobile layout should constrain the page to the viewport width");
  assert.ok(stylesCss.includes("#inkCanvas"), "dynamic background canvas should be styled");
}

function createElement(id) {
  const listeners = {};
  const classes = new Set();
  const styleValues = new Map();
  const contextCalls = [];
  return {
    id,
    value: "",
    checked: false,
    disabled: false,
    hidden: false,
    dataset: {},
    files: [],
    width: 0,
    height: 0,
    clientWidth: 960,
    clientHeight: 520,
    innerHTML: "",
    textContent: "",
    style: {
      setProperty(name, value) {
        styleValues.set(name, String(value));
      },
      getPropertyValue(name) {
        return styleValues.get(name) || "";
      },
      removeProperty(name) {
        styleValues.delete(name);
      },
    },
    classList: {
      values: classes,
      toggle(name, enabled) {
        if (enabled === undefined) {
          if (classes.has(name)) classes.delete(name);
          else classes.add(name);
        } else if (enabled) classes.add(name);
        else classes.delete(name);
      },
      contains(name) {
        return classes.has(name);
      },
    },
    appendChild() {},
    click() {
      this.dataset.clicked = "true";
      if (typeof listeners.click === "function") {
        return listeners.click({ currentTarget: this, target: this });
      }
      return undefined;
    },
    remove() {},
    getContext(type) {
      if (type !== "2d") return null;
      this.dataset.contextType = type;
      const canvas = this;
      const noop = function noop(...args) {
        contextCalls.push([this && this.__name ? this.__name : "call", args]);
        canvas.dataset.drawCalls = String(Number(canvas.dataset.drawCalls || "0") + 1);
      };
      return {
        clearRect: noop,
        fillRect: noop,
        beginPath: noop,
        ellipse: noop,
        fill: noop,
        stroke: noop,
        moveTo: noop,
        lineTo: noop,
        save: noop,
        restore: noop,
        setTransform: noop,
        closePath: noop,
        arc: noop,
        fillText: noop,
        set fillStyle(value) {
          canvas.dataset.lastFillStyle = String(value);
        },
        set strokeStyle(value) {
          canvas.dataset.lastStrokeStyle = String(value);
        },
        set lineWidth(value) {
          canvas.dataset.lastLineWidth = String(value);
        },
        set globalAlpha(value) {
          canvas.dataset.lastGlobalAlpha = String(value);
        },
        set filter(value) {
          canvas.dataset.lastFilter = String(value);
        },
      };
    },
    addEventListener(type, handler) {
      listeners[type] = handler;
    },
    listener(type) {
      return listeners[type];
    },
  };
}

function createBrowserContext(options = {}) {
  const ids = [
    "sampleSelect",
    "fileUploadGroup",
    "fileInput",
    "fileUploadBtn",
    "fileNameLabel",
    "promptInput",
    "generateBtn",
    "generateImageBtn",
    "clearBtn",
    "charCount",
    "runStatus",
    "previewFrame",
    "resultTools",
    "agentMessages",
    "agentInput",
    "agentSendBtn",
    "agentQuickExplain",
    "agentQuickSteps",
    "diagramType",
    "elapsedTime",
    "downloadBtn",
    "downloadPngBtn",
    "downloadPptBtn",
    "scoreHints",
    "imageStatus",
    "imagePreview",
    "downloadImageBtn",
    "imageFocusBtn",
    "zoomOutBtn",
    "zoomInBtn",
    "fitViewBtn",
    "focusViewBtn",
    "editSvgBtn",
    "zoomLevel",
    "inkCanvas",
  ];
  const elements = Object.fromEntries(ids.map((id) => [id, createElement(id)]));
  const body = createElement("body");
  const storage = new Map();
  const fetchCalls = [];
  const pipelineSteps = [createElement("step1"), createElement("step2"), createElement("step3"), createElement("step4")];
  let resolveDelayedImage = null;
  const imagePayload = {
    base64: "ZmFrZS1pbWFnZQ==",
    dataUrl: "data:image/png;base64,ZmFrZS1pbWFnZQ==",
  };

  return {
    elements,
    storage,
    fetchCalls,
    context: {
      console,
      performance: { now: () => 1 },
      requestAnimationFrame: (callback) => callback(),
      devicePixelRatio: 1,
      localStorage: {
        getItem: (key) => storage.get(key) || null,
        setItem: (key, value) => storage.set(key, String(value)),
        removeItem: (key) => storage.delete(key),
      },
      document: {
        body,
        createElement: (tag) => createElement(tag),
        getElementById: (id) => elements[id] || null,
        querySelectorAll: (selector) => (selector === ".pipeline-step" ? pipelineSteps : []),
      },
      URL: {
        createObjectURL: () => "blob:test",
        revokeObjectURL() {},
      },
      Blob: function Blob(parts, options) {
        this.parts = parts;
        this.options = options;
      },
      FormData: class FormData {
        constructor() {
          this.values = [];
        }
        append(name, value) {
          this.values.push([name, value]);
        }
      },
      fetch: async (url, init) => {
        const requestBody =
          init && typeof init.body === "string" && init.body
            ? JSON.parse(init.body)
            : {};
        fetchCalls.push({ url: String(url), init: init || {}, body: requestBody });

        if (String(url).includes("/api/generate-diagram")) {
          if (options.failDiagram) {
            return {
              ok: false,
              json: async () => ({
                error: "Kimi failed with sk-test-secret-1234567890",
                attempts: [{ modelLabel: "Kimi K2.6", error: "Bearer sk-test-secret-1234567890 invalid" }],
              }),
            };
          }
          return {
            ok: true,
            json: async () => ({
              source: "ai",
              elapsedMs: 123,
              svg: '<svg viewBox="0 0 320 180"><g id="mock-node" data-node-id="mock"><rect id="mock-shape" x="20" y="20" width="120" height="60"/><text x="80" y="55">AI规划</text></g></svg>',
              model: { title: "AI规划示意图", type: "flow", terms: ["AI规划"], text: requestBody.text || "" },
              scoreHints: ["Kimi K2.6 Agent"],
              spec: { title: "AI规划示意图", nodes: [{ id: "mock", label: "AI规划" }], edges: [] },
            }),
          };
        }

        if (String(url).includes("/api/diagram-agent")) {
          const wantsUpdate = requestBody.allowDiagramUpdate === true;
          return {
            ok: true,
            json: async () => ({
              answer: wantsUpdate ? "这篇材料主要在讲从输入到结构化流程图的关键步骤。" : "我是 Kimi K2.6 驱动的论文理解 Agent。",
              elapsedMs: 88,
              shouldUpdateDiagram: wantsUpdate,
              svg: wantsUpdate ? '<svg viewBox="0 0 320 180"><g id="agent-node" data-node-id="agent"><rect id="agent-shape" x="40" y="30" width="160" height="70"/><text x="120" y="68">Agent同步</text></g></svg>' : "",
              model: wantsUpdate ? { title: "Agent同步示意图", type: "flow", terms: ["Agent同步"], text: "Agent同步" } : null,
              scoreHints: wantsUpdate ? ["Kimi K2.6 Agent · 对话同步"] : [],
              spec: wantsUpdate ? { title: "Agent同步示意图", nodes: [{ id: "agent", label: "Agent同步" }], edges: [] } : null,
            }),
          };
        }

        if (String(url).includes("/api/extract-text")) {
          const uploadedFile = init?.body?.values?.find((entry) => entry[0] === "file")?.[1];
          const uploadedName = String(uploadedFile?.name || "");
          const inferredKind = uploadedName.toLowerCase().endsWith(".docx") ? "docx" : uploadedName.toLowerCase().endsWith(".pdf") ? "pdf" : "txt";
          return {
            ok: true,
            json: async () => ({
              kind: options.extractKind || inferredKind,
              text: "Uploaded flow text",
              charCount: "Uploaded flow text".length,
            }),
          };
        }

        if (String(url).includes("/api/generate-image")) {
          if (options.delayImage) {
            return new Promise((resolve) => {
              resolveDelayedImage = () =>
                resolve({
                  ok: true,
                  json: async () => ({
                    ...imagePayload,
                    prompt: requestBody.title || "AI image prompt",
                  }),
                });
            });
          }
          return {
            ok: true,
            json: async () => ({
              ...imagePayload,
              prompt: requestBody.title || "AI image prompt",
            }),
          };
        }

        return {
          ok: false,
          status: 404,
          statusText: "Not Found",
          json: async () => ({ error: "not found" }),
          text: async () => JSON.stringify({ error: "not found" }),
        };
      },
      Math,
    },
    resolveDelayedImage() {
      assert.equal(typeof resolveDelayedImage, "function", "delayed image request should be pending");
      resolveDelayedImage();
    },
  };
}

async function run() {
  assertHomePageShell();
  const indexHtml = fs.readFileSync(path.join(appDir, "index.html"), "utf8");
  assert.ok(indexHtml.includes(".pdf"), "file input should accept PDF descriptions");
  assert.ok(indexHtml.includes(".docx"), "file input should accept Word DOCX descriptions");

  childProcess.execFileSync(process.execPath, ["run", "build"], {
    cwd: appDir,
    encoding: "utf8",
  });

  const bundlePath = path.join(appDir, "dist", "app.js");
  const code = fs.readFileSync(bundlePath, "utf8");
  const { context, elements, fetchCalls } = createBrowserContext();
  vm.runInNewContext(code, context, { filename: bundlePath });

  const delayed = createBrowserContext({ delayImage: true });
  vm.runInNewContext(code, delayed.context, { filename: bundlePath });
  const delayedRender = delayed.elements.generateBtn.listener("click")();
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(delayed.elements.downloadBtn.disabled, false, "SVG export should unlock while image-2 is still generating");
  assert.equal(delayed.elements.downloadPptBtn.disabled, false, "PPTX export should unlock while image-2 is still generating");
  assert.equal(delayed.elements.agentInput.disabled, false, "Agent should unlock while image-2 is still generating");
  assert.equal(delayed.elements.imageStatus.textContent, "生成中", "image panel should clearly show image-2 is still running");
  assert.equal(
    await Promise.race([delayedRender.then(() => "resolved"), new Promise((resolve) => setTimeout(() => resolve("pending"), 0))]),
    "resolved",
    "SVG render should not await image-2 completion"
  );
  delayed.resolveDelayedImage();

  const failing = createBrowserContext({ failDiagram: true });
  vm.runInNewContext(code, failing.context, { filename: bundlePath });
  await failing.elements.generateBtn.listener("click")();
  assert.equal(failing.elements.runStatus.textContent, "模型调用失败", "failed model calls should have a clear status");
  assert.ok(failing.elements.previewFrame.innerHTML.includes("错误详情"), "failed model calls should expose collapsible details");
  assert.ok(!failing.elements.previewFrame.innerHTML.includes("sk-test-secret"), "error details should not expose API keys");
  assert.ok(failing.elements.previewFrame.innerHTML.includes("请重试"), "canvas error should show a concise retry hint");

  assert.equal(elements.inkCanvas.dataset.contextType, "2d", "dynamic background should initialize a 2d canvas");
  assert.equal(elements.inkCanvas.dataset.animated, "true", "dynamic background should draw at least one frame");
  assert.ok(elements.promptInput.value.includes("5G核心网与多接入边缘计算"), "browser bundle should initialize the default sample");
  assert.equal(elements.sampleSelect.value, "mec");
  assert.equal(typeof elements.generateBtn.listener("click"), "function", "generate button should receive a click handler");
  assert.equal(typeof elements.zoomInBtn.listener("click"), "function", "zoom in button should receive a click handler");
  assert.equal(typeof elements.zoomOutBtn.listener("click"), "function", "zoom out button should receive a click handler");
  assert.equal(typeof elements.fitViewBtn.listener("click"), "function", "fit view button should receive a click handler");
  assert.equal(typeof elements.focusViewBtn.listener("click"), "function", "focus view button should receive a click handler");
  assert.equal(typeof elements.editSvgBtn.listener("click"), "function", "SVG edit button should receive a click handler");
  assert.equal(typeof elements.imageFocusBtn.listener("click"), "function", "image focus button should receive a click handler");
  assert.equal(typeof elements.generateImageBtn.listener("click"), "function", "manual image button should receive a click handler");
  assert.equal(typeof elements.fileUploadBtn.listener("click"), "function", "file upload button should receive a click handler");
  assert.equal(typeof elements.agentSendBtn.listener("click"), "function", "agent send button should receive a click handler");
  assert.equal(typeof elements.agentQuickExplain.listener("click"), "function", "agent explain quick action should receive a click handler");
  assert.equal(typeof elements.agentQuickSteps.listener("click"), "function", "agent steps quick action should receive a click handler");
  assert.equal(elements.editSvgBtn.disabled, true, "SVG edit button should be disabled before a diagram is generated");
  assert.equal(elements.generateImageBtn.disabled, true, "manual image button should be disabled before an SVG is generated");
  assert.equal(elements.agentInput.disabled, true, "agent input should be locked before an SVG is generated");
  assert.equal(elements.agentSendBtn.disabled, true, "agent send should be disabled before an SVG is generated");
  assert.equal(context.document.body.classList.contains("has-generated"), false, "result tools should start collapsed before generation");
  assert.equal(elements.fileUploadGroup.hidden, true, "file upload area should be hidden while an official sample is selected");
  assert.equal(elements.fileUploadGroup.classList.contains("is-hidden"), true, "hidden upload area should expose hidden styling");
  elements.sampleSelect.value = "";
  elements.sampleSelect.listener("change")();
  assert.equal(elements.promptInput.value, "", "manual input should clear sample text until a file is chosen");
  assert.equal(elements.fileUploadGroup.hidden, false, "manual input should reveal the file upload area");
  elements.fileUploadBtn.listener("click")();
  assert.equal(elements.fileInput.dataset.clicked, "true", "file upload button should open the native file picker");
  elements.agentInput.value = "你是什么模型？";
  await elements.agentSendBtn.listener("click")();
  assert.equal(
    fetchCalls.filter((call) => call.url.includes("/api/diagram-agent")).length,
    0,
    "agent should not call backend before SVG generation"
  );
  assert.equal(elements.zoomLevel.textContent, "100%", "preview zoom should initialize at 100%");
  elements.zoomInBtn.listener("click")();
  assert.equal(elements.zoomLevel.textContent, "110%", "zoom in should update the preview zoom readout");
  assert.equal(elements.previewFrame.style.getPropertyValue("--preview-scale"), "1.1");
  elements.fitViewBtn.listener("click")();
  assert.equal(elements.zoomLevel.textContent, "100%", "fit view should reset the preview zoom readout");
  elements.focusViewBtn.listener("click")();
  assert.equal(context.document.body.classList.contains("is-focus-mode"), true, "focus view should toggle body focus mode");
  elements.zoomInBtn.listener("click")();
  elements.fitViewBtn.listener("click")();
  assert.equal(context.document.body.classList.contains("is-focus-mode"), false, "fit view should return from focus mode to the main interface");
  assert.equal(elements.focusViewBtn.textContent, "沉浸", "returning to the main interface should reset the focus button label");
  assert.equal(elements.focusViewBtn.dataset.active, "false", "returning to the main interface should clear the focus button active state");
  assert.equal(elements.zoomLevel.textContent, "100%", "returning to the main interface should reset zoom to 100%");
  elements.imageFocusBtn.listener("click")();
  assert.equal(context.document.body.classList.contains("is-image-focus-mode"), true, "image focus should enter AI image immersive mode");
  assert.equal(elements.imageFocusBtn.textContent, "退出", "image focus button should become an exit control");
  elements.fitViewBtn.listener("click")();
  assert.equal(context.document.body.classList.contains("is-image-focus-mode"), false, "home should return from AI image immersive mode to the main interface");
  assert.equal(elements.imageFocusBtn.textContent, "沉浸", "returning home should reset the image focus button label");
  elements.sampleSelect.value = "mec";
  elements.sampleSelect.listener("change")();
  await elements.generateBtn.listener("click")();
  assert.equal(elements.runStatus.textContent, "Kimi K2.6 规划完成");
  assert.ok(elements.previewFrame.innerHTML.includes("<svg"), "clicking generate should render SVG into the preview");
  assert.ok(elements.scoreHints.innerHTML.includes("Kimi K2.6 Agent"), "AI generation should expose the model planning hint");
  assert.equal(elements.downloadBtn.disabled, false, "SVG download should be enabled after generation");
  assert.equal(elements.downloadPngBtn.disabled, false, "PNG download should be enabled after generation");
  assert.equal(elements.downloadPptBtn.disabled, false, "PPTX download should be enabled after generation");
  assert.equal(elements.editSvgBtn.disabled, false, "SVG edit button should be enabled after generation");
  assert.equal(elements.generateImageBtn.disabled, false, "manual image button should be enabled after SVG generation");
  assert.equal(elements.agentInput.disabled, false, "agent input should unlock after SVG generation");
  assert.equal(elements.agentSendBtn.disabled, false, "agent send should be enabled after SVG generation");
  assert.equal(context.document.body.classList.contains("has-generated"), true, "result tools should expand after generation");
  assert.equal(
    fetchCalls.filter((call) => call.url.includes("/api/generate-image")).length,
    1,
    "image generation should use the local proxy after SVG generation"
  );
  assert.equal(
    fetchCalls.filter((call) => call.url.includes("/v1/images/generations")).length,
    0,
    "browser code should not call the external image API directly"
  );
  const svgBeforeAnswerOnly = elements.previewFrame.innerHTML;
  elements.agentInput.value = "你是什么模型？";
  await elements.agentSendBtn.listener("click")();
  assert.equal(
    fetchCalls.filter((call) => call.url.includes("/api/diagram-agent")).length,
    1,
    "answer-only agent question should call the diagram agent endpoint after SVG generation"
  );
  const answerOnlyCall = fetchCalls.find((call) => call.url.includes("/api/diagram-agent"));
  assert.equal(answerOnlyCall.body.allowDiagramUpdate, false, "answer-only questions should not allow SVG updates");
  assert.ok(elements.agentMessages.innerHTML.includes("Kimi K2.6"), "answer-only agent response should render");
  assert.equal(elements.previewFrame.innerHTML, svgBeforeAnswerOnly, "answer-only agent response should not update the canvas");
  elements.agentInput.value = "这张流程图讲的是什么？应该怎么理解？";
  await elements.agentSendBtn.listener("click")();
  const diagramQuestionCall = fetchCalls.filter((call) => call.url.includes("/api/diagram-agent")).at(-1);
  assert.equal(diagramQuestionCall.body.allowDiagramUpdate, false, "questions about the current diagram should not mutate the SVG");
  assert.equal(elements.previewFrame.innerHTML, svgBeforeAnswerOnly, "diagram explanation questions should keep the canvas unchanged");
  elements.agentInput.value = "不要中心节点指向四面八方，调整为输入层 -> 数据预处理 -> 智能体核心处理 -> 记忆分层操作 -> 能力评测 -> 结果输出。";
  await elements.agentSendBtn.listener("click")();
  assert.equal(
    fetchCalls.filter((call) => call.url.includes("/api/diagram-agent")).length,
    3,
    "agent send should call the diagram agent endpoint"
  );
  const agentCall = fetchCalls.filter((call) => call.url.includes("/api/diagram-agent")).at(-1);
  assert.ok(agentCall.url.includes("/api/diagram-agent"), "agent questions should use the stable answer-only endpoint");
  assert.ok(agentCall.body.question.includes("中心节点"), "agent request should include the user's structural edit");
  assert.equal(agentCall.body.allowDiagramUpdate, false, "agent should stay answer-only even for structural rewrite wording");
  assert.ok(agentCall.body.text.includes("5G核心网"), "agent request should include the current document text");
  assert.ok(agentCall.body.currentSvg.includes("<svg"), "agent request should include current SVG context");
  assert.ok(elements.agentMessages.innerHTML.includes("Kimi K2.6"), "agent response should render into the chat stream");
  assert.equal(elements.previewFrame.innerHTML, svgBeforeAnswerOnly, "agent response should not update the SVG canvas");
  assert.equal(elements.downloadBtn.disabled, false, "answer-only agent should keep SVG download enabled");
  assert.equal(elements.generateImageBtn.disabled, false, "answer-only agent should keep manual image generation enabled");

  await elements.generateImageBtn.listener("click")();
  assert.equal(
    elements.imageStatus.textContent,
    "已生成",
    "manual image generation should succeed after SVG generation"
  );
  assert.ok(elements.imagePreview.innerHTML.includes("<img"), "manual image generation should render an image preview");
  assert.equal(elements.downloadImageBtn.disabled, false, "image download should be enabled after manual image success");
  assert.equal(
    fetchCalls.filter((call) => call.url.includes("/api/generate-image")).length,
    2,
    "manual image generation should call the local image proxy once more",
  );
  await elements.generateImageBtn.listener("click")();
  assert.equal(
    fetchCalls.filter((call) => call.url.includes("/api/generate-image")).length,
    3,
    "manual image generation should support retry from the image result area"
  );
  elements.editSvgBtn.listener("click")();
  assert.equal(context.document.body.classList.contains("is-svg-edit-mode"), true, "SVG edit mode should toggle on from the toolbar");
  assert.equal(elements.previewFrame.classList.contains("is-editing"), true, "preview frame should expose edit mode styling");
  assert.equal(elements.editSvgBtn.dataset.active, "true", "edit button should expose its active state");
  elements.editSvgBtn.listener("click")();
  assert.equal(context.document.body.classList.contains("is-svg-edit-mode"), false, "SVG edit mode should toggle off from the toolbar");
  assert.equal(elements.previewFrame.classList.contains("is-editing"), false, "preview frame should leave edit mode styling");
  elements.promptInput.value = "新的系统描述：采集、清洗、索引、检索和反馈闭环。";
  elements.promptInput.listener("input")();
  assert.equal(elements.charCount.textContent, `${elements.promptInput.value.length} 字`, "typing should update the input character count");
  assert.equal(elements.runStatus.textContent, "待生成", "typing new text should make the input stage visibly ready");
  assert.equal(elements.downloadBtn.disabled, true, "typing new text should disable stale SVG download");
  assert.equal(elements.downloadPptBtn.disabled, true, "typing new text should disable stale PPTX download");
  assert.equal(elements.editSvgBtn.disabled, true, "typing new text should disable stale SVG editing");
  assert.equal(context.document.body.classList.contains("has-generated"), false, "typing new input should collapse generated result tools");
  assert.ok(elements.previewFrame.innerHTML.includes("输入已更新"), "typing new text should replace stale preview with an actionable message");
  elements.sampleSelect.value = "ooda";
  elements.sampleSelect.listener("change")();
  assert.ok(elements.promptInput.value.includes("OODA"), "selecting a sample should fill the text area");
  assert.equal(elements.runStatus.textContent, "待生成", "selecting a sample should keep the input stage ready");
  assert.equal(elements.fileUploadGroup.hidden, true, "selecting an official sample should hide the manual file upload area");
  assert.equal(elements.generateImageBtn.disabled, true, "changing input should reset manual image button until new SVG is generated");
  assert.equal(elements.downloadImageBtn.disabled, true, "changing input should clear stale manual image output");
  assert.equal(context.document.body.classList.contains("has-generated"), false, "selecting another sample should keep result tools collapsed");
  elements.sampleSelect.value = "";
  elements.sampleSelect.listener("change")();
  elements.fileInput.files = [{ name: "赛题6 AI自动生成示意图.docx" }];
  await elements.fileInput.listener("change")({ target: elements.fileInput });
  assert.equal(elements.sampleSelect.value, "", "uploading a description should clear the selected sample");
  assert.equal(elements.promptInput.value, "Uploaded flow text", "uploading a description should fill the text area");
  assert.equal(elements.fileNameLabel.textContent, "已选择 赛题6 AI自动生成示意图.docx", "uploading a description should show the selected file name");
  assert.ok(elements.runStatus.textContent.includes("DOCX"), "uploading a DOCX should show DOCX status");
  assert.equal(elements.generateBtn.disabled, false, "uploading extracted text should leave generate available");
  elements.clearBtn.listener("click")();
  assert.equal(elements.generateImageBtn.disabled, true, "clear input should disable manual image generation");
  assert.equal(elements.downloadImageBtn.disabled, true, "clear input should disable image download");
  assert.equal(context.document.body.classList.contains("has-generated"), false, "clear input should leave generated result tools collapsed");
  assert.ok(elements.imagePreview.innerHTML.includes("点击“生成”"), "clear input should reset the image preview hint");
  await elements.generateBtn.listener("click")();
  assert.equal(elements.runStatus.textContent, "请输入描述", "empty generation should show a Chinese validation status");
  assert.ok(elements.previewFrame.innerHTML.includes("请输入描述文字"), "empty generation should explain what the user needs to do");
}

run()
  .then(() => {
    console.log("browser bundle tests passed");
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
