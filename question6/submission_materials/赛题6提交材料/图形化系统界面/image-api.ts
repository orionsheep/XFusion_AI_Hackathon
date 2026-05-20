// @ts-nocheck
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AutoDiagramImageApi = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DEFAULT_IMAGE_API = {
    endpoint: "https://jmrai.net/v1/images/generations",
    model: "gpt-image-2",
    responseFormat: "b64_json",
  };

  const TYPE_LABELS = {
    architecture: "分层架构图",
    loop: "动态反馈闭环图",
    comparison: "对比示意图",
    research_pipeline: "科研方法流程图",
    generic: "通用流程结构图",
  };

  function compactText(text, limit = 900) {
    return String(text || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, limit);
  }

  function buildImagePrompt(input) {
    const title = input.title || "企业示意图";
    const type = TYPE_LABELS[input.type] || input.type || "企业示意图";
    const hints = Array.isArray(input.hints) ? input.hints.slice(0, 8).join("、") : "";
    const sourceText = compactText(input.text, 1000);
    return [
      `使用 gpt-image-2 生成一张企业级技术示意图。`,
      `主题：${title}`,
      `图类型：${type}`,
      `设计要求：简明、专业、结构清晰、信息层次分明，适合技术文档/方案汇报/评审展示。`,
      `画面要求：白色或浅灰背景，扁平矢量风格，模块对齐，箭头清晰，避免复杂装饰、噪声、写实摄影效果和夸张渐变。`,
      `文字要求：尽量保留关键中英文术语，术语拼写准确，字号统一，中文优先，英文缩写作为辅助标签。`,
      hints ? `评分关注点：${hints}` : "",
      `输入描述：${sourceText}`,
      `输出应像专业设计师绘制的科研/企业架构示意图，不要生成海报、插画人物或纯装饰背景。`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  function buildImageRequest(prompt, options = {}) {
    return {
      model: options.model || DEFAULT_IMAGE_API.model,
      prompt,
      response_format: options.responseFormat || DEFAULT_IMAGE_API.responseFormat,
    };
  }

  function extractBase64Image(payload) {
    if (payload && typeof payload.b64_json === "string" && payload.b64_json) {
      return payload.b64_json;
    }
    if (payload && Array.isArray(payload.data)) {
      const item = payload.data.find((entry) => entry && typeof entry.b64_json === "string" && entry.b64_json);
      if (item) return item.b64_json;
    }
    throw new Error("No base64 image found in API response");
  }

  function toDataUrl(base64, mimeType = "image/png") {
    return `data:${mimeType};base64,${base64}`;
  }

  async function generateImage(input, options = {}) {
    const fetchImpl = options.fetchImpl || (typeof fetch === "function" ? fetch : null);
    if (!fetchImpl) throw new Error("fetch is not available in this runtime");
    const apiKey = options.apiKey || "";
    if (!apiKey.trim()) throw new Error("Image API key is required");

    const endpoint = options.endpoint || DEFAULT_IMAGE_API.endpoint;
    const prompt = options.prompt || buildImagePrompt(input);
    const requestBody = buildImageRequest(prompt, options);
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify(requestBody),
    });
    const rawText = await response.text();
    let payload;
    try {
      payload = rawText ? JSON.parse(rawText) : {};
    } catch (error) {
      throw new Error(`Image API returned non-JSON response: ${rawText.slice(0, 180)}`);
    }
    if (!response.ok) {
      const message = payload.error?.message || payload.message || rawText || response.statusText;
      throw new Error(`Image API request failed (${response.status}): ${message}`);
    }
    const base64 = extractBase64Image(payload);
    return {
      base64,
      dataUrl: toDataUrl(base64),
      prompt,
      request: requestBody,
      payload,
    };
  }

  return {
    DEFAULT_IMAGE_API,
    buildImagePrompt,
    buildImageRequest,
    extractBase64Image,
    toDataUrl,
    generateImage,
  };
});
