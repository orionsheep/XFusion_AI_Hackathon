const assert = require("node:assert");

const { buildFileName, extractSvgSize, svgToPngDataUrl } = require("./export-utils.ts");

function assertParseableSvg(svg) {
  const source = String(svg || "");
  assert.match(source, /^<svg[\s>]/u, "SVG should have an svg root element");
  assert.match(source, /<\/svg>$/u, "SVG should have a closing svg root element");
  const stack = [];
  const tags = source.matchAll(/<\/?([A-Za-z][\w:.-]*)(?:\s[^<>]*)?>/gu);
  for (const match of tags) {
    const raw = match[0];
    const tag = match[1];
    if (/^<\?/u.test(raw) || /^<!--/u.test(raw) || /\/>$/u.test(raw)) continue;
    if (raw.startsWith("</")) {
      assert.equal(stack.pop(), tag, `SVG tag nesting should close ${tag}`);
    } else {
      stack.push(tag);
    }
  }
  assert.deepEqual(stack, [], "SVG tag stack should be balanced");
}

async function testPngExportDimensions() {
  const originalDocument = globalThis.document;
  const originalImage = globalThis.Image;
  const originalUrl = globalThis.URL;
  const canvases = [];
  const drawCalls = [];

  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, "canvas");
      const canvas = {
        width: 0,
        height: 0,
        getContext(kind) {
          assert.equal(kind, "2d");
          return {
            set fillStyle(value) {
              this._fillStyle = value;
            },
            fillRect(x, y, w, h) {
              drawCalls.push({ op: "fillRect", x, y, w, h });
            },
            drawImage(_image, x, y, w, h) {
              drawCalls.push({ op: "drawImage", x, y, w, h });
            },
          };
        },
        toDataURL(type) {
          assert.equal(type, "image/png");
          return `data:image/png;base64,${Buffer.from(`${this.width}x${this.height}`).toString("base64")}`;
        },
      };
      canvases.push(canvas);
      return canvas;
    },
  } as any;
  globalThis.Image = class {
    onload = null as null | (() => void);

    set src(_value) {
      queueMicrotask(() => this.onload && this.onload());
    }
  } as any;
  globalThis.URL = {
    createObjectURL() {
      return "blob:mock-svg";
    },
    revokeObjectURL() {},
  } as any;

  try {
    const dataUrl = await svgToPngDataUrl('<svg viewBox="0 0 1180 920" width="1180" height="920"><rect x="0" y="0" width="1180" height="920"/></svg>');
    assert.match(dataUrl, /^data:image\/png;base64,/u, "PNG export should return a PNG data URL");
    assert.ok(canvases[0].width > 1000, `PNG width should be valid, got ${canvases[0].width}`);
    assert.ok(canvases[0].height > 700, `PNG height should be valid, got ${canvases[0].height}`);
    assert.ok(drawCalls.some((call) => call.op === "drawImage" && call.w === canvases[0].width && call.h === canvases[0].height));
  } finally {
    globalThis.document = originalDocument;
    globalThis.Image = originalImage;
    globalThis.URL = originalUrl;
  }
}

async function run() {
  assert.equal(buildFileName("企业流程/结构:示意图", "svg"), "企业流程_结构_示意图.svg");
  assert.equal(buildFileName("", "png"), "generated-diagram.png");
  const parseableSvg = '<svg viewBox="0 0 1180 920" width="1180" height="920"><g><rect x="0" y="0" width="1180" height="920"/></g></svg>';
  assertParseableSvg(parseableSvg);
  assert.deepEqual(extractSvgSize(parseableSvg), {
    width: 1180,
    height: 920,
  });
  assert.deepEqual(extractSvgSize("<svg></svg>"), {
    width: 1024,
    height: 768,
  });
  await testPngExportDimensions();
}

run()
  .then(() => {
    console.log("export utils tests passed");
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
