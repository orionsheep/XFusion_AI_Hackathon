// GENERATED_BY_OPENCLAW_LLM: true
// ORIGINAL_INSTRUCTION: 读取当前温湿度
// GENERATED_AT: 2026-05-18T19:01:17.659Z
// LLM_MODEL: kimi-k2.6
// TASK_INTENT: read

import { run } from "../scripts/hardware_runtime";

export * from "../scripts/hardware_runtime";

async function main(): Promise<void> {
  try {
    const result = await run(process.argv.slice(2));
    console.log(JSON.stringify(result));
    process.exitCode = result.ok ? 0 : 1;
  } catch (error) {
    const errorResult = { ok: false, error: String(error) };
    console.log(JSON.stringify(errorResult));
    process.exitCode = 1;
  }
}

if (typeof module !== "undefined" && !module.parent) {
  main();
}
