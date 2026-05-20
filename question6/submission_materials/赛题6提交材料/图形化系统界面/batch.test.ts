const assert = require("node:assert");
const childProcess = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const appDir = __dirname;
const { parseArgs } = require("./batch.ts");

const DESC = "\u63cf\u8ff0";

function startMockServer(handler) {
  if (!globalThis.Bun || typeof Bun.serve !== "function") {
    throw new Error("batch tests require Bun.serve for local API mocks");
  }
  return Bun.serve({
    port: 0,
    fetch: handler,
  });
}

function runBatch(args, env = {}) {
  return new Promise((resolve, reject) => {
    childProcess.execFile(
      process.execPath,
      [path.join(appDir, "batch.ts"), ...args],
      {
        encoding: "utf8",
        timeout: 30000,
        env: {
          ...process.env,
          KIMI_API_KEY: "",
          JMRAI_API_KEY: "",
          IMAGE_API_KEY: "",
          ...env,
        },
      },
      (error, stdout, stderr) => {
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          reject(error);
          return;
        }
        resolve(stdout + stderr);
      }
    );
  });
}

async function run() {
  const parsed = parseArgs(["--input", "dataset", "--output", "out", "--ai", "--model", "kimi-k2.6", "--concurrency", "2"]);
  assert.equal(parsed.ai, true);
  assert.equal(parsed.model, "kimi-k2.6");
  assert.equal(parsed.concurrency, 2);

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "autodiagram-batch-"));
  const inputDir = path.join(tempRoot, "dataset");
  const outputDir = path.join(tempRoot, "out");
  fs.mkdirSync(inputDir);
  fs.writeFileSync(
    path.join(inputDir, `Knowledge_${DESC}.txt`),
    "\u4f01\u4e1a\u77e5\u8bc6\u5e93\u7cfb\u7edf\u5305\u542b\u91c7\u96c6\u3001\u6e05\u6d17\u3001\u7d22\u5f15\u3001\u68c0\u7d22\u548c\u6cbb\u7406\u6a21\u5757\u3002",
    "utf8"
  );
  fs.writeFileSync(path.join(inputDir, `Agile_${DESC}.txt`), "Compare waterfall model with agile iterative model and feedback loop.", "utf8");
  fs.writeFileSync(path.join(inputDir, "ignore.txt"), "this should be ignored", "utf8");

  const output = await runBatch(["--input", inputDir, "--output", outputDir]);

  assert.match(output, /Generated 2 SVG file/);
  const generated = fs.readdirSync(outputDir).filter((file) => file.endsWith(".svg")).sort();
  assert.deepEqual(generated, ["Agile.svg", "Knowledge.svg"].sort());
  const genericSvg = fs.readFileSync(path.join(outputDir, "Knowledge.svg"), "utf8");
  assert.match(genericSvg, /^<svg/);
  assert.ok(genericSvg.includes("\u91c7\u96c6"));

  const aiInputDir = path.join(tempRoot, "ai-dataset");
  const aiOutputDir = path.join(tempRoot, "ai-out");
  fs.mkdirSync(aiInputDir);
  fs.writeFileSync(path.join(aiInputDir, `Mock_${DESC}.txt`), "Mock flow includes intake, planning, delivery.", "utf8");
  const authHeaders = [];
  const kimiServer = startMockServer(async (request) => {
    authHeaders.push(request.headers.get("authorization") || "");
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                diagramSpec: {
                  title: "Mock Flow",
                  diagramType: "flow",
                  nodes: [
                    { id: "intake", label: "Intake", description: "Collect request" },
                    { id: "plan", label: "Planning", description: "Plan work" },
                    { id: "deliver", label: "Delivery", description: "Deliver output" },
                  ],
                  edges: [
                    { from: "intake", to: "plan", label: "then" },
                    { from: "plan", to: "deliver", label: "then" },
                  ],
                },
              }),
            },
          },
        ],
      }),
      { headers: { "content-type": "application/json" } }
    );
  });
  try {
    const aiOutput = await runBatch(
      ["--input", aiInputDir, "--output", aiOutputDir, "--ai", "--kimi-base-url", `http://127.0.0.1:${kimiServer.port}/v1`],
      {}
    );
    assert.match(aiOutput, /Generated 1 SVG file/);
    assert.equal(authHeaders.length, 1);
    assert.match(authHeaders[0], /^Bearer sk-/);
    assert.ok(fs.readFileSync(path.join(aiOutputDir, "Mock.svg"), "utf8").includes("Mock Flow"));
  } finally {
    kimiServer.stop(true);
  }

  const failingServer = startMockServer(async () => new Response(JSON.stringify({ error: { message: "mock upstream down" } }), { status: 502 }));
  try {
    await assert.rejects(
      () =>
        runBatch(["--input", aiInputDir, "--output", path.join(tempRoot, "failed-ai-out"), "--ai", "--kimi-base-url", `http://127.0.0.1:${failingServer.port}/v1`], {}),
      (error) => (error.status === 1 || error.code === 1) && String(error.stdout || "").includes(`FAILED Mock_${DESC}.txt`)
    );
  } finally {
    failingServer.stop(true);
  }

  const imageOutputDir = path.join(tempRoot, "image-out");
  const imageOutput = await runBatch(
    ["--input", inputDir, "--output", outputDir, "--with-image", "--image-output", imageOutputDir],
    {
      JMRAI_API_KEY: "test-key",
      JMRAI_MOCK_IMAGE_BASE64: Buffer.from("fake png bytes").toString("base64"),
    }
  );
  assert.match(imageOutput, /Generated 2 image file/);
  const pngs = fs.readdirSync(imageOutputDir).filter((file) => file.endsWith(".png")).sort();
  assert.deepEqual(pngs, ["Agile.png", "Knowledge.png"].sort());

  const imageAuthHeaders = [];
  const imageServer = startMockServer(async (request) => {
    imageAuthHeaders.push(request.headers.get("authorization") || "");
    return new Response(
      JSON.stringify({
        data: [{ b64_json: Buffer.from("real mock image").toString("base64") }],
      }),
      { headers: { "content-type": "application/json" } }
    );
  });
  try {
    const hardcodedImageDir = path.join(tempRoot, "hardcoded-image-out");
    const hardcodedImageOutput = await runBatch(
      [
        "--input",
        aiInputDir,
        "--output",
        path.join(tempRoot, "hardcoded-image-svg"),
        "--with-image",
        "--image-output",
        hardcodedImageDir,
        "--endpoint",
        `http://127.0.0.1:${imageServer.port}/v1/images/generations`,
      ],
      {}
    );
    assert.match(hardcodedImageOutput, /Generated 1 image file/);
    assert.equal(imageAuthHeaders.length, 1);
    assert.match(imageAuthHeaders[0], /^Bearer sk-/);
    assert.ok(fs.existsSync(path.join(hardcodedImageDir, "Mock.png")));
  } finally {
    imageServer.stop(true);
  }

  const d2OutputDir = path.join(tempRoot, "d2-src");
  const d2Output = await runBatch(["--input", inputDir, "--output", outputDir, "--renderer", "d2", "--d2-output", d2OutputDir], {});
  assert.match(d2Output, /D2-rendered SVG/);
  assert.ok(fs.readFileSync(path.join(d2OutputDir, "Agile.d2"), "utf8").includes("Agile"));
  assert.ok(fs.readFileSync(path.join(outputDir, "Agile.svg"), "utf8").includes("data-d2-version"));
}

run()
  .then(() => console.log("batch tests passed"))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
