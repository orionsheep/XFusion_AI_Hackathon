import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

function findRoot(start: string): string {
  let current = start;
  while (current !== path.dirname(current)) {
    if (existsSync(path.join(current, "package.json")) && existsSync(path.join(current, "skills"))) {
      return current;
    }
    current = path.dirname(current);
  }
  return process.cwd();
}

const ROOT = findRoot(__dirname);
const INCLUDE_DIRS = ["openclaw", "skills", "config", "scripts", "generated", "tests", "docs", "logs"];
const INCLUDE_FILES = ["README.md", "package.json", "package-lock.json", "tsconfig.json"];
const SKIP_NAMES = new Set(["node_modules", "dist-js", "__pycache__", ".pytest_cache", ".DS_Store"]);

function parseOut(argv: string[]): string {
  const index = argv.indexOf("--out");
  return path.resolve(index >= 0 ? argv[index + 1] ?? path.join(ROOT, "dist", "submission_source.zip") : path.join(ROOT, "dist", "submission_source.zip"));
}

function copyDirectory(source: string, target: string): void {
  if (!existsSync(source)) {
    return;
  }
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    if (SKIP_NAMES.has(entry.name)) {
      continue;
    }
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) {
      copyDirectory(from, to);
    } else if (entry.isFile()) {
      mkdirSync(path.dirname(to), { recursive: true });
      copyFileSync(from, to);
    }
  }
}

function main(): number {
  const out = parseOut(process.argv.slice(2));
  const staging = path.join(ROOT, "dist", "submission-staging");
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  mkdirSync(path.dirname(out), { recursive: true });

  for (const directory of INCLUDE_DIRS) {
    copyDirectory(path.join(ROOT, directory), path.join(staging, directory));
  }
  for (const file of INCLUDE_FILES) {
    const source = path.join(ROOT, file);
    if (existsSync(source)) {
      copyFileSync(source, path.join(staging, file));
    }
  }

  rmSync(out, { force: true });
  const archive =
    process.platform === "win32"
      ? spawnSync("powershell.exe", ["-NoProfile", "-Command", `Compress-Archive -Path '${staging}\\*' -DestinationPath '${out}' -Force`], {
          cwd: ROOT,
          encoding: "utf8",
        })
      : spawnSync("zip", ["-qr", out, "."], { cwd: staging, encoding: "utf8" });

  rmSync(staging, { recursive: true, force: true });
  if (archive.status !== 0) {
    console.error(archive.stderr || archive.stdout);
    return archive.status ?? 1;
  }
  console.log(out);
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}
