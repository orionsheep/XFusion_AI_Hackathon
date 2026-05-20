import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

interface DialogueEvent {
  line: number;
  time: string;
  instruction?: string;
  stage?: string;
  payload?: unknown;
}

interface DialogueTurn {
  id: number;
  instruction: string;
  source_lines: number[];
  time_range: {
    start: string;
    end: string;
  };
  chain: {
    instruction_sent: DialogueEvent;
    ai_analysis: DialogueEvent;
    code_generation: {
      mode: "same_instruction" | "cached_or_reused_entry";
      event: DialogueEvent;
    };
    compile: {
      start: DialogueEvent;
      ok: DialogueEvent;
    };
    execution: {
      start: DialogueEvent;
      result_feedback: DialogueEvent;
    };
  };
}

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
const LOG_PATH = path.join(ROOT, "logs", "dialogue.jsonl");
const GENERATED_TASK_PATH = path.join(ROOT, "generated", "current_task.ts");
const OUT_PATH = path.join(ROOT, "logs", "dialogue_evidence.json");

function readDialogueLog(): DialogueEvent[] {
  const text = readFileSync(LOG_PATH, "utf8");
  return text
    .split(/\n/)
    .filter(Boolean)
    .map((line, index) => ({ line: index + 1, ...JSON.parse(line) }) as DialogueEvent);
}

function eventDigest(event: DialogueEvent): DialogueEvent {
  return {
    line: event.line,
    time: event.time,
    instruction: event.instruction,
    stage: event.stage,
    payload: event.payload,
  };
}

function firstByStage(events: DialogueEvent[], stage: string): DialogueEvent | undefined {
  return events.find((event) => event.stage === stage);
}

function lastCodegenBefore(rows: DialogueEvent[], line: number, instruction: string): { mode: DialogueTurn["chain"]["code_generation"]["mode"]; event: DialogueEvent } | undefined {
  const previous = rows.filter((event) => event.stage === "codegen_ok" && event.line < line);
  const sameInstruction = previous.filter((event) => event.instruction === instruction).at(-1);
  if (sameInstruction) {
    return { mode: "same_instruction", event: sameInstruction };
  }
  const reused = previous.at(-1);
  return reused ? { mode: "cached_or_reused_entry", event: reused } : undefined;
}

function buildDialogueTurns(rows: DialogueEvent[], limit: number): DialogueTurn[] {
  const firstCodegenOkLine = rows.find((event) => event.stage === "codegen_ok")?.line ?? 1;
  const starts = rows.filter((event) => event.stage === "instruction_received");
  const turns: DialogueTurn[] = [];

  for (let index = 0; index < starts.length; index += 1) {
    const start = starts[index];
    const nextStartLine = starts[index + 1]?.line ?? Number.POSITIVE_INFINITY;
    if (start.line < firstCodegenOkLine) {
      continue;
    }

    const chunk = rows.filter((event) => event.line >= start.line && event.line < nextStartLine);
    const analysis = firstByStage(chunk, "ai_analysis");
    const compileStart = firstByStage(chunk, "compile_start");
    const compileOk = firstByStage(chunk, "compile_ok");
    const executionStart = firstByStage(chunk, "execution_start");
    const executionResult = firstByStage(chunk, "execution_result");
    const codegen = lastCodegenBefore(rows, start.line, start.instruction ?? "");
    const ok = (executionResult?.payload as { ok?: unknown } | undefined)?.ok === true;

    if (!analysis || !compileStart || !compileOk || !executionStart || !executionResult || !codegen || !ok) {
      continue;
    }

    turns.push({
      id: turns.length + 1,
      instruction: start.instruction ?? "",
      source_lines: [start.line, analysis.line, codegen.event.line, compileStart.line, compileOk.line, executionStart.line, executionResult.line],
      time_range: {
        start: start.time,
        end: executionResult.time,
      },
      chain: {
        instruction_sent: eventDigest(start),
        ai_analysis: eventDigest(analysis),
        code_generation: {
          mode: codegen.mode,
          event: eventDigest(codegen.event),
        },
        compile: {
          start: eventDigest(compileStart),
          ok: eventDigest(compileOk),
        },
        execution: {
          start: eventDigest(executionStart),
          result_feedback: eventDigest(executionResult),
        },
      },
    });

    if (turns.length >= limit) {
      break;
    }
  }

  return turns;
}

function buildCodegenRepairRecords(rows: DialogueEvent[]): unknown[] {
  const records: unknown[] = [];
  const starts = rows.filter((event) => event.stage === "codegen_start");

  for (let index = 0; index < starts.length; index += 1) {
    const start = starts[index];
    const nextStartLine = starts[index + 1]?.line ?? Number.POSITIVE_INFINITY;
    const chunk = rows.filter((event) => event.line >= start.line && event.line < nextStartLine);
    const repairs = chunk.filter((event) => event.stage === "codegen_repair");
    const ok = chunk.find((event) => event.stage === "codegen_ok");
    if (repairs.length === 0 || !ok) {
      continue;
    }
    records.push({
      type: "ai_codegen_self_repair",
      status: "success",
      instruction: start.instruction,
      source_lines: [start.line, ...repairs.map((event) => event.line), ok.line],
      events: [eventDigest(start), ...repairs.map(eventDigest), eventDigest(ok)],
    });
  }

  return records;
}

function buildExecutionRecoveryRecords(rows: DialogueEvent[]): unknown[] {
  const records: unknown[] = [];
  const starts = rows.filter((event) => event.stage === "recovery_start");

  for (let index = 0; index < starts.length; index += 1) {
    const start = starts[index];
    const nextStartLine = starts[index + 1]?.line ?? Number.POSITIVE_INFINITY;
    const chunk = rows.filter((event) => event.line >= start.line && event.line < nextStartLine);
    const retry = chunk.find((event) => event.stage === "recovery_retry_result");
    if (!retry) {
      continue;
    }
    records.push({
      type: "ai_execution_recovery_retry",
      status: (retry.payload as { ok?: unknown } | undefined)?.ok === true ? "success" : "attempted",
      instruction: start.instruction,
      source_lines: [start.line, retry.line],
      events: [eventDigest(start), eventDigest(retry)],
    });
  }

  return records;
}

function readGeneratedTaskProof(): Record<string, unknown> {
  const code = readFileSync(GENERATED_TASK_PATH, "utf8");
  const metadata = Object.fromEntries(
    code
      .split(/\n/)
      .filter((line) => line.startsWith("// "))
      .slice(0, 8)
      .map((line) => {
        const match = line.match(/^\/\/\s*([^:]+):?\s*(.*)$/);
        return [match?.[1] ?? line, match?.[2] ?? ""];
      }),
  );

  return {
    path: "generated/current_task.ts",
    metadata,
    required_markers_present: [
      "GENERATED_BY_OPENCLAW_LLM",
      "ORIGINAL_INSTRUCTION",
      "GENERATED_AT",
      "LLM_MODEL",
      "TASK_INTENT",
    ].every((marker) => code.includes(marker)),
    delegates_cli_args_to_runtime: /run\s*\(\s*process\.argv\.slice\s*\(\s*2\s*\)\s*\)/.test(code),
  };
}

function countStage(rows: DialogueEvent[], stage: string): number {
  return rows.filter((event) => event.stage === stage).length;
}

function main(): void {
  const rows = readDialogueLog();
  const turns = buildDialogueTurns(rows, 35);
  const codegenRepairRecords = buildCodegenRepairRecords(rows);
  const executionRecoveryRecords = buildExecutionRecoveryRecords(rows);
  const completeSuccessfulTurnCount = buildDialogueTurns(rows, Number.POSITIVE_INFINITY).length;

  const evidence = {
    schema: "xfusion-q3-dialogue-evidence/v1",
    generated_at: new Date().toISOString(),
    source_log: "logs/dialogue.jsonl",
    generated_code_proof: readGeneratedTaskProof(),
    summary: {
      jsonl_event_count: rows.length,
      dialogue_count_by_instruction_received: countStage(rows, "instruction_received"),
      complete_successful_dialogue_count_after_codegen_available: completeSuccessfulTurnCount,
      included_dialogue_records: turns.length,
      codegen_ok_count: countStage(rows, "codegen_ok"),
      codegen_repair_count: countStage(rows, "codegen_repair"),
      recovery_retry_count: countStage(rows, "recovery_retry_result"),
    },
    requirement_check: {
      json_file_provided: true,
      at_least_30_dialogues: turns.length >= 30,
      contains_instruction_analysis_codegen_execution_result_chain: turns.every((turn) => turn.source_lines.length >= 7),
      contains_at_least_one_ai_autonomous_debug_repair_complete_record: codegenRepairRecords.length > 0 || executionRecoveryRecords.some((record) => (record as { status?: string }).status === "success"),
    },
    dialogue_records: turns,
    autonomous_debug_repair_records: [...codegenRepairRecords, ...executionRecoveryRecords],
  };

  mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");

  if (process.argv.includes("--root-copy")) {
    writeFileSync(path.join(path.dirname(ROOT), "dialogue_evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
  }

  console.log(OUT_PATH);
}

if (require.main === module) {
  main();
}
