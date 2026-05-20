// @ts-nocheck
const fs = require("node:fs");
const path = require("node:path");
const { generateDiagram } = require("./generator.ts");
const { generateAiDiagram } = require("./ai-planner.ts");
const { extractTextFromUpload } = require("./document-extract.ts");
const { buildD2Source, renderD2Svg } = require("./d2-renderer.ts");
const { DEFAULT_IMAGE_API, generateImage } = require("./image-api.ts");

const HARDCODED_KIMI_API_KEY = "sk-D6MOquEvJhXGQpxAiTvZmyWXWAyURSRujDPUGmUDiHWMJyRu";
const HARDCODED_IMAGE_API_KEY = "sk-8nBvTli9sEkAYSVhrdBmOW81wZ5kbVPIOaNGgjNQL7foSN0O";
const DESCRIPTION_SUFFIX_RE = /_(?:\u63cf\u8ff0|鎻忚堪)\.(txt|pdf|docx)$/u;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (item === "--input" || item === "-i") {
      args.input = argv[++i];
    } else if (item === "--output" || item === "-o") {
      args.output = argv[++i];
    } else if (item === "--with-image") {
      args.withImage = true;
    } else if (item === "--image-output") {
      args.imageOutput = argv[++i];
    } else if (item === "--api-key-env") {
      args.apiKeyEnv = argv[++i];
    } else if (item === "--endpoint") {
      args.endpoint = argv[++i];
    } else if (item === "--renderer") {
      args.renderer = argv[++i];
    } else if (item === "--d2-output") {
      args.d2Output = argv[++i];
    } else if (item === "--ai") {
      args.ai = true;
    } else if (item === "--fallback") {
      args.fallback = true;
    } else if (item === "--model") {
      args.model = argv[++i];
    } else if (item === "--kimi-base-url") {
      args.kimiBaseUrl = argv[++i];
    } else if (item === "--concurrency") {
      args.concurrency = Math.max(1, Number(argv[++i]) || 1);
    } else if (item === "--help" || item === "-h") {
      args.help = true;
    }
  }
  return args;
}

function usage() {
  return [
    "Usage:",
    '  bun batch.ts --input "dataset" --output "../diagram-results"',
    '  bun batch.ts --input "dataset" --output "../diagram-results" --renderer d2 --d2-output "../D2-source"',
    '  bun batch.ts --input "dataset" --output "../diagram-results" --with-image --image-output "../AI-image-results"',
    "",
    "Reads every *_鎻忚堪.txt / *_鎻忚堪.pdf / *_鎻忚堪.docx file under the input directory and writes editable SVG files.",
    "AI mode: --ai --model kimi-k2.6 --kimi-base-url http://218.28.9.108:50053/v1 --concurrency 2",
    "Add --fallback if failed AI samples should still write a local fallback SVG.",
    "Optional image generation uses model gpt-image-2. Competition keys are built in; env vars may override them.",
    "AI failures exit non-zero by default. Add --fallback to write local fallback SVGs and keep a zero-exit batch run.",
  ].join("\n");
}

function walkFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(fullPath));
    } else if (entry.isFile() && DESCRIPTION_SUFFIX_RE.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files.sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
}

function outputName(inputFile) {
  return path.basename(inputFile).replace(DESCRIPTION_SUFFIX_RE, ".svg");
}

function d2OutputName(inputFile) {
  return path.basename(inputFile).replace(DESCRIPTION_SUFFIX_RE, ".d2");
}

function resolveBatchImageApiKey(options = {}) {
  return (
    process.env[options.apiKeyEnv || "JMRAI_API_KEY"] ||
    process.env.IMAGE_API_KEY ||
    HARDCODED_IMAGE_API_KEY
  );
}

async function maybeWriteImage(text, diagramResult, imageTarget, options) {
  if (!options.withImage) return null;
  const mockBase64 = process.env.JMRAI_MOCK_IMAGE_BASE64;
  let base64;
  let prompt = "";
  if (mockBase64) {
    base64 = mockBase64;
  } else {
    const apiKey = resolveBatchImageApiKey(options);
    if (!apiKey.trim()) {
      throw new Error(`Image API key missing. Set ${options.apiKeyEnv || "JMRAI_API_KEY"} before using --with-image.`);
    }
    const image = await generateImage(
      {
        title: diagramResult.model.title,
        type: diagramResult.model.type,
        text,
        hints: diagramResult.scoreHints,
      },
      {
        apiKey,
        endpoint: options.endpoint || DEFAULT_IMAGE_API.endpoint,
      }
    );
    base64 = image.base64;
    prompt = image.prompt;
  }
  fs.mkdirSync(path.dirname(imageTarget), { recursive: true });
  fs.writeFileSync(imageTarget, Buffer.from(base64, "base64"));
  return { output: imageTarget, prompt };
}

async function writeOptionalImage(text, diagramResult, imageTarget, options, sourceName) {
  if (!options.withImage) return { image: null, error: null };
  try {
    const image = await maybeWriteImage(text, diagramResult, imageTarget, options);
    return { image, error: null };
  } catch (error) {
    console.log(`IMAGE_FAIL ${sourceName}: ${error.message}`);
    return { image: null, error: error.message };
  }
}

function mimeForFile(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return "text/plain";
}

async function readInputText(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".txt") {
    return fs.readFileSync(file, "utf8");
  }
  const result = await extractTextFromUpload({
    fileName: path.basename(file),
    mimeType: mimeForFile(file),
    bytes: fs.readFileSync(file),
  });
  return result.text;
}

async function generateDiagramForText(text, file, options) {
  if (!options.ai) return generateDiagram(text);
  return generateAiDiagram(text, {
    sourceName: path.basename(file),
    model: options.model,
    baseUrl: options.kimiBaseUrl,
    apiKey: process.env[options.apiKeyEnv || "KIMI_API_KEY"] || process.env.KIMI_API_KEY || HARDCODED_KIMI_API_KEY,
    allowFallback: options.fallback === true,
  });
}

async function generateBatch(inputDir, outputDir, options = {}) {
  const resolvedInput = path.resolve(inputDir);
  const resolvedOutput = path.resolve(outputDir);
  if (!fs.existsSync(resolvedInput) || !fs.statSync(resolvedInput).isDirectory()) {
    throw new Error(`Input directory does not exist: ${resolvedInput}`);
  }
  fs.mkdirSync(resolvedOutput, { recursive: true });
  const resolvedImageOutput = path.resolve(options.imageOutput || path.join(path.dirname(resolvedOutput), "AI鐢熷浘缁撴灉"));
  if (options.withImage) fs.mkdirSync(resolvedImageOutput, { recursive: true });
  const resolvedD2Output = path.resolve(options.d2Output || path.join(path.dirname(resolvedOutput), "D2-source"));
  if (options.renderer === "d2") fs.mkdirSync(resolvedD2Output, { recursive: true });
  const files = walkFiles(resolvedInput);
  const results = [];
  let imageCount = 0;
  let d2Count = 0;
  let cursor = 0;
  async function processFile(file) {
    const started = Date.now();
    const text = await readInputText(file);
    try {
      const result = await generateDiagramForText(text, file, options);
      const target = path.join(resolvedOutput, outputName(file));
      let svg = result.svg;
      let d2Output = null;
      let d2Error = null;
      if (options.renderer === "d2") {
        try {
          const source = buildD2Source(result.model, text);
          d2Output = path.join(resolvedD2Output, d2OutputName(file));
          fs.writeFileSync(d2Output, source, "utf8");
          svg = await renderD2Svg(source);
          d2Count += 1;
        } catch (error) {
          d2Error = error.message;
          console.log(`D2_FAIL ${path.basename(file)}: ${error.message}`);
        }
      }
      fs.writeFileSync(target, svg, "utf8");
      const imageTarget = path.join(resolvedImageOutput, outputName(file).replace(/\.svg$/u, ".png"));
      const { image, error: imageError } = await writeOptionalImage(text, result, imageTarget, options, path.basename(file));
      if (image) imageCount += 1;
      results.push({
        input: file,
        output: target,
        d2Output,
        d2Error,
        imageOutput: image?.output || null,
        imageError,
        type: result.model.type,
        elapsedMs: Date.now() - started,
        ok: true,
      });
      console.log(`OK ${path.basename(file)} -> ${path.basename(target)} [${result.model.type}] ${Date.now() - started}ms`);
    } catch (error) {
      if (options.fallback !== true) {
        results.push({
          input: file,
          output: null,
          imageOutput: null,
          imageError: null,
          type: "error",
          elapsedMs: Date.now() - started,
          ok: false,
          error: error.message,
        });
        console.log(`FAILED ${path.basename(file)}: ${error.message}`);
        return;
      }
      const fallback = generateDiagram(`绀烘剰鍥剧敓鎴愬け璐ュ厹搴曘€傚師濮嬫枃浠讹細${path.basename(file)}銆傞敊璇細${error.message}`, {
        type: "generic",
        title: path.basename(file, ".txt"),
      });
      const target = path.join(resolvedOutput, outputName(file));
      fs.writeFileSync(target, fallback.svg, "utf8");
      const imageTarget = path.join(resolvedImageOutput, outputName(file).replace(/\.svg$/u, ".png"));
      const { image, error: imageError } = await writeOptionalImage(text, fallback, imageTarget, options, path.basename(file));
      if (image) imageCount += 1;
      results.push({
        input: file,
        output: target,
        imageOutput: image?.output || null,
        imageError,
        type: "generic",
        elapsedMs: Date.now() - started,
        ok: false,
        error: error.message,
      });
      console.log(`FALLBACK ${path.basename(file)} -> ${path.basename(target)} ${Date.now() - started}ms`);
    }
  }
  const concurrency = Math.max(1, Math.min(Number(options.concurrency) || 1, Math.max(files.length, 1)));
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (cursor < files.length) {
        const file = files[cursor];
        cursor += 1;
        await processFile(file);
      }
    })
  );
  results.imageCount = imageCount;
  results.d2Count = d2Count;
  return results;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.input || !args.output) {
    console.log(usage());
    process.exit(args.help ? 0 : 1);
  }
  const results = await generateBatch(args.input, args.output, {
    withImage: args.withImage,
    imageOutput: args.imageOutput,
    apiKeyEnv: args.apiKeyEnv,
    endpoint: args.endpoint,
    renderer: args.renderer,
    d2Output: args.d2Output,
    ai: args.ai,
    fallback: args.fallback,
    model: args.model,
    kimiBaseUrl: args.kimiBaseUrl,
    concurrency: args.concurrency,
  });
  const failed = results.filter((item) => !item.ok).length;
  const generated = results.filter((item) => item.output).length;
  const failureLabel = args.fallback ? "Fallbacks" : "Failures";
  console.log(`Generated ${generated} SVG file(s) in ${path.resolve(args.output)}. ${failureLabel}: ${failed}.`);
  if (args.withImage) {
    console.log(`Generated ${results.imageCount || 0} image file(s) in ${path.resolve(args.imageOutput || path.join(path.dirname(path.resolve(args.output)), "AI鐢熷浘缁撴灉"))}.`);
  }
  if (args.renderer === "d2") {
    console.log(`Generated ${results.d2Count || 0} D2-rendered SVG file(s). D2 source in ${path.resolve(args.d2Output || path.join(path.dirname(path.resolve(args.output)), "D2-source"))}.`);
  }
  process.exit(failed && !args.fallback ? 1 : 0);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = {
  parseArgs,
  walkFiles,
  outputName,
  d2OutputName,
  generateBatch,
};
