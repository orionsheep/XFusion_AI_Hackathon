const assert = require("node:assert");

const {
  DEFAULT_IMAGE_API,
  buildImagePrompt,
  buildImageRequest,
  extractBase64Image,
} = require("./image-api.ts");

function run() {
  assert.equal(DEFAULT_IMAGE_API.endpoint, "https://jmrai.net/v1/images/generations");
  assert.equal(DEFAULT_IMAGE_API.model, "gpt-image-2");
  assert.equal(DEFAULT_IMAGE_API.responseFormat, "b64_json");

  const prompt = buildImagePrompt({
    title: "5G核心网与MEC融合架构",
    type: "architecture",
    text: "包含AUSF、PCF、NEF、AMF、SMF、UPF、MEC Function、MEP、DN，体现控制面与用户面分离。",
    hints: ["分层架构", "控制流与数据流区分"],
  });
  assert.ok(prompt.includes("5G核心网与MEC融合架构"));
  assert.ok(prompt.includes("gpt-image-2"));
  assert.ok(prompt.includes("AUSF"));
  assert.ok(prompt.includes("企业级技术示意图"));
  assert.ok(prompt.length < 2400);

  const request = buildImageRequest(prompt);
  assert.deepEqual(request, {
    model: "gpt-image-2",
    prompt,
    response_format: "b64_json",
  });

  assert.equal(extractBase64Image({ data: [{ b64_json: "abc" }] }), "abc");
  assert.equal(extractBase64Image({ b64_json: "xyz" }), "xyz");
  assert.throws(() => extractBase64Image({ data: [] }), /No base64 image/);
}

run();
console.log("image api tests passed");
