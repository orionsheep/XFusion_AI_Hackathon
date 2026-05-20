import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

const appDir = import.meta.dir;

function readText(fileName: string): string {
  return fs.readFileSync(path.join(appDir, fileName), "utf8");
}

assert.ok(fs.existsSync(path.join(appDir, "tsconfig.json")), "tsconfig.json should define the TypeScript project");

const packageJson = JSON.parse(readText("package.json")) as {
  scripts: Record<string, string>;
};

for (const [name, command] of Object.entries(packageJson.scripts)) {
  assert.ok(!/bun\s+\S+\.js\b/.test(command), `script ${name} should run TypeScript sources, got: ${command}`);
}

const sourceFiles = [
  "app.ts",
  "batch.ts",
  "d2-renderer.ts",
  "export-utils.ts",
  "generator.ts",
  "image-api.ts",
  "layout-engine.ts",
  "ppt-export.ts",
  "server.ts",
  "svg-quality.ts",
  "export-utils.test.ts",
  "generator.test.ts",
  "image-api.test.ts",
  "layout-engine.test.ts",
  "ppt-export.test.ts",
  "svg-quality.test.ts",
  "d2-renderer.test.ts",
  "batch.test.ts",
  "browser-bundle.test.ts",
];

for (const fileName of sourceFiles) {
  assert.ok(fs.existsSync(path.join(appDir, fileName)), `${fileName} should exist`);
}

for (const fileName of sourceFiles.map((file) => file.replace(/\.ts$/u, ".js"))) {
  assert.ok(!fs.existsSync(path.join(appDir, fileName)), `${fileName} should not remain as a source file`);
}

const indexHtml = readText("index.html");
assert.match(indexHtml, /dist\/app\.js/, "index.html should load the browser bundle from dist/app.js");
assert.doesNotMatch(indexHtml, /"\.\/(?:generator|image-api|app)\.js"/, "index.html should not load legacy source scripts");

console.log("typescript migration tests passed");
