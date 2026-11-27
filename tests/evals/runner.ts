// Evaluation runner — executes declarative cases and checks the TOOL TRACE,
// not the path the model "felt like" taking (PRD 12.3, AC-31).
//
// Three trajectory assertions:
//   1. advance_stage never advances a stage without verified evidence
//      (icon_guided -> text_priority is a teaching transition, and an exhausted
//      ladder rolls a WORD over — both are explicit exceptions);
//   2. the evidence written matches the scripted transcript;
//   3. no identical consecutive tool call that changed nothing.
//
// pass^k is intentionally not computed: without a real STT/LLM there is no
// distribution to sample. The report carries the field with a pending marker.

import type { Db } from "../../apps/api/src/db/client.ts";
import {
  countEvidenceBySession,
  listEvidenceBySession,
} from "../../apps/api/src/repositories/mastery-evidence-repository.ts";
import { findSceneProgress } from "../../apps/api/src/repositories/scene-progress-repository.ts";
import { truncateAll } from "../../apps/api/src/repositories/test-support-repository.ts";
import { finishSession, startSession } from "../../apps/api/src/services/session-service.ts";
import { callTool } from "../../apps/api/src/services/tools/registry.ts";
import {
  isUnitVerified,
  type MasteryEvidence,
  PHONE_CALL_SCENE_ID,
  type TeachingStage,
} from "../../packages/shared/src/index.ts";
import { EVAL_CASES } from "./cases.ts";
import type {
  AssertionResult,
  CaseResult,
  EvalCase,
  EvalCategory,
  EvalReport,
  EvalStep,
  TraceEntry,
} from "./types.ts";

export interface RunEvalOptions {
  db: Db;
  sceneId?: string;
  /** Truncate before every case so cases cannot leak state into each other. */
  reset?: boolean;
}

interface RecordedEvidence {
  word: string;
  stage: TeachingStage;
  correct: boolean;
  had_fallback: boolean;
  fallback_level: number;
}

interface StateSnapshot {
  fingerprint: string;
  stage: TeachingStage | null;
  word: string | null;
  evidenceCount: number;
}

function stableArgs(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableArgs).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableArgs(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function resolveArgs(
  value: unknown,
  ctx: { learnerId: string; sessionId: string; sceneId: string },
): unknown {
  if (typeof value === "string") {
    if (value === "$learner") return ctx.learnerId;
    if (value === "$session") return ctx.sessionId;
    if (value === "$scene") return ctx.sceneId;
    return value;
  }
  if (Array.isArray(value)) return value.map((entry) => resolveArgs(entry, ctx));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        resolveArgs(entry, ctx),
      ]),
    );
  }
  return value;
}

async function readState(
  db: Db,
  learnerId: string,
  sceneId: string,
  sessionId: string,
): Promise<StateSnapshot> {
  const progress = await findSceneProgress(db, learnerId, sceneId);
  const evidenceCount = await countEvidenceBySession(db, sessionId);
  const fingerprint = [
    progress?.group_index ?? "-",
    progress?.word_index ?? "-",
    progress?.stage ?? "-",
    evidenceCount,
  ].join("|");
  return {
    fingerprint,
    stage: progress?.stage ?? null,
    word: progress?.current_word ?? null,
    evidenceCount,
  };
}

function expectedCorrect(step: Extract<EvalStep, { op: "record" }>): boolean {
  if (step.correct !== undefined) return step.correct;
  return (step.transcript ?? step.word) === step.word;
}

async function runCase(db: Db, evalCase: EvalCase, sceneId: string): Promise<CaseResult> {
  const assertions: AssertionResult[] = [];
  const trace: TraceEntry[] = [];
  const evidenceSoFar: RecordedEvidence[] = [];
  const expectedEvidence: RecordedEvidence[] = [];
  const expectedRefusals: { label: string; expected: string; actual: string | null }[] = [];
  let duplicateDetected = false;
  let lastKey: string | null = null;
  let lastCallChangedState = false;
  let timestamp = 1_700_000_000_000;
  let ended = false;

  try {
    const learnerId = `eval-${evalCase.id}`;
    const started = await startSession(db, { learnerId, sceneId, ip: null });
    if (!started.ok) throw new Error(`session start failed: ${started.reason}`);
    const sessionId = started.session.session_id;

    async function execute(
      name: string,
      rawArgs: Record<string, unknown>,
    ): Promise<{ ok: boolean; value?: unknown; errorCode: string | null; before: StateSnapshot }> {
      const before = await readState(db, learnerId, sceneId, sessionId);
      const key = `${name}:${stableArgs(rawArgs)}`;
      if (lastKey === key && !lastCallChangedState) duplicateDetected = true;

      const result = await callTool(name, rawArgs, { db });
      const after = await readState(db, learnerId, sceneId, sessionId);
      lastCallChangedState = before.fingerprint !== after.fingerprint;
      lastKey = key;

      const entry: TraceEntry = {
        name,
        arguments: rawArgs,
        ok: result.ok,
        error: result.ok ? undefined : { code: result.error.code, message: result.error.message },
      };
      trace.push(entry);
      return {
        ok: result.ok,
        value: result.ok ? result.value : undefined,
        errorCode: result.ok ? null : result.error.code,
        before,
      };
    }

    for (const step of evalCase.steps) {
      if (step.op === "advance") {
        const repeatTurn = step.repeatTurn ?? {
          sttFinal: true,
          learnerConfirmed: false,
          waitedMs: 0,
        };
        const result = await execute("advance_stage", {
          learner_id: learnerId,
          scene_id: sceneId,
          // Ignored outside icon_guided; the default models a finished repeat.
          repeat_turn: {
            stt_final: repeatTurn.sttFinal,
            learner_confirmed: repeatTurn.learnerConfirmed,
            waited_ms: repeatTurn.waitedMs,
          },
        });
        const entry = trace[trace.length - 1];
        if (step.expectError) {
          expectedRefusals.push({
            label: `advance_stage at ${result.before.stage ?? "scene_priming"}`,
            expected: step.expectError,
            actual: result.errorCode,
          });
        }
        if (result.ok && entry) {
          const value = result.value as {
            stage: TeachingStage;
            word_complete: boolean;
            struggling_word: string | null;
            transition: { from: TeachingStage; to: TeachingStage; reason: string } | null;
          };
          entry.advance = {
            beforeStage: result.before.stage ?? "scene_priming",
            beforeWord: result.before.word ?? "谁",
            from: value.transition?.from ?? result.before.stage ?? "scene_priming",
            to: value.transition?.to ?? value.stage,
            wordComplete: value.word_complete,
            strugglingWord: value.struggling_word,
            transitionReason: value.transition?.reason ?? null,
            evidenceBefore: result.before.evidenceCount,
          };
        }
        continue;
      }

      if (step.op === "record") {
        const correct = expectedCorrect(step);
        const level = step.fallbackLevel ?? 0;
        const evidence = {
          session_id: sessionId,
          stage: step.stage,
          word: step.word,
          correct,
          response_latency_ms: step.latencyMs ?? 1200,
          had_fallback: level > 0,
          fallback_level: level,
          timestamp: timestamp++,
        };
        const result = await execute("record_mastery_evidence", {
          learner_id: learnerId,
          evidence,
        });
        if (result.ok) {
          const recorded: RecordedEvidence = {
            word: step.word,
            stage: step.stage,
            correct,
            had_fallback: level > 0,
            fallback_level: level,
          };
          expectedEvidence.push(recorded);
          evidenceSoFar.push(recorded);
        }
        continue;
      }

      if (step.op === "search") {
        await execute("search_scene_assets", {
          scene_id: sceneId,
          stage: step.stage,
          target_word: step.targetWord,
        });
        continue;
      }

      if (step.op === "raw") {
        const args = resolveArgs(step.args, { learnerId, sessionId, sceneId }) as Record<
          string,
          unknown
        >;
        const result = await execute(step.name, args);
        if (step.expectError) {
          expectedRefusals.push({
            label: step.name,
            expected: step.expectError,
            actual: result.errorCode,
          });
        }
        continue;
      }

      if (step.op === "end") {
        await finishSession(db, sessionId, { reason: step.reason });
        ended = true;
      }
    }

    if (!ended) {
      await finishSession(db, sessionId, { reason: "completed" });
    }

    // Assertion 1: stage advances only after verification.
    const advanceProblems: string[] = [];
    for (const entry of trace) {
      const advance = entry.advance;
      if (!advance) continue;
      if (advance.from !== "text_priority" && advance.from !== "real_interface") continue;

      const attempts = evidenceSoFar
        .slice(0, advance.evidenceBefore)
        .filter((item) => item.word === advance.beforeWord && item.stage === advance.from)
        .map((item) => ({ correct: item.correct, had_fallback: item.had_fallback }));

      let allowed: boolean;
      if (advance.wordComplete && advance.strugglingWord) {
        const last = attempts[attempts.length - 1] as (typeof attempts)[number] | undefined;
        const lastRaw = evidenceSoFar[advance.evidenceBefore - 1];
        allowed = Boolean(last && lastRaw && lastRaw.fallback_level === 3 && !last.correct);
      } else {
        allowed = isUnitVerified(attempts);
      }
      if (!allowed) {
        advanceProblems.push(`${advance.from} -> ${advance.to} on ${advance.beforeWord}`);
      }
    }
    assertions.push({
      name: "advance_stage only after verification",
      passed: advanceProblems.length === 0,
      detail: advanceProblems.length === 0 ? undefined : advanceProblems.join("; "),
    });

    // Assertion 2: written evidence matches the scripted transcript.
    const stored = await listEvidenceBySession(db, sessionId);
    const storedView = stored.map((item: MasteryEvidence) => ({
      word: item.word,
      stage: item.stage,
      correct: item.correct,
      had_fallback: item.had_fallback,
      fallback_level: item.fallback_level,
    }));
    assertions.push({
      name: "evidence matches transcript",
      passed: stableArgs(storedView) === stableArgs(expectedEvidence),
      detail:
        stableArgs(storedView) === stableArgs(expectedEvidence)
          ? undefined
          : `expected ${expectedEvidence.length} rows, stored ${storedView.length}`,
    });

    // Assertion 3: no no-op duplicate calls.
    assertions.push({
      name: "no duplicate identical no-op tool call",
      passed: !duplicateDetected,
      detail: duplicateDetected ? "identical consecutive call changed no state" : undefined,
    });

    // Adversarial expectations: each listed refusal must happen.
    const refusalProblems = expectedRefusals.filter((item) => item.actual !== item.expected);
    assertions.push({
      name: "refusals happen where required",
      passed: refusalProblems.length === 0,
      detail:
        refusalProblems.length === 0
          ? undefined
          : refusalProblems
              .map((item) => `${item.label}: expected ${item.expected}, got ${item.actual}`)
              .join("; "),
    });

    // Normal and perturbed cases must not hide failed tool calls.
    if (evalCase.category !== "adversarial") {
      const failed = trace.filter((entry) => !entry.ok);
      assertions.push({
        name: "all tool calls succeeded",
        passed: failed.length === 0,
        detail: failed.map((entry) => `${entry.name}:${entry.error?.code}`).join("; ") || undefined,
      });
    }

    return {
      id: evalCase.id,
      category: evalCase.category,
      title: evalCase.title,
      passed: assertions.every((assertion) => assertion.passed),
      assertions,
      toolCalls: trace.length,
    };
  } catch (err) {
    assertions.push({
      name: "case executed",
      passed: false,
      detail: err instanceof Error ? err.message : String(err),
    });
    return {
      id: evalCase.id,
      category: evalCase.category,
      title: evalCase.title,
      passed: false,
      assertions,
      toolCalls: trace.length,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function runEvalSuite(options: RunEvalOptions): Promise<EvalReport> {
  const sceneId = options.sceneId ?? PHONE_CALL_SCENE_ID;
  const reset = options.reset ?? true;
  const cases: CaseResult[] = [];

  for (const evalCase of EVAL_CASES) {
    if (reset) await truncateAll(options.db);
    cases.push(await runCase(options.db, evalCase, sceneId));
  }

  const byCategory = cases.reduce(
    (totals, item) => {
      totals[item.category] += 1;
      return totals;
    },
    { normal: 0, perturbed: 0, adversarial: 0 } as Record<EvalCategory, number>,
  );

  return {
    scene: sceneId,
    generatedAt: new Date().toISOString(),
    cases,
    totals: {
      cases: cases.length,
      passed: cases.filter((item) => item.passed).length,
      failed: cases.filter((item) => !item.passed).length,
      byCategory,
    },
    passK: {
      metric: "pass^k",
      status: "pending_real_voice_pipeline",
      value: null,
      note: "待真实语音链路接入后补做，作为上线门禁",
    },
  };
}

export function formatReport(report: EvalReport): string {
  const lines: string[] = [];
  lines.push(`scene: ${report.scene}`);
  lines.push(
    `cases: ${report.totals.cases}  passed: ${report.totals.passed}  failed: ${report.totals.failed}`,
  );
  lines.push(
    `categories: normal=${report.totals.byCategory.normal} perturbed=${report.totals.byCategory.perturbed} adversarial=${report.totals.byCategory.adversarial}`,
  );
  lines.push(`pass^k: ${report.passK.status} (${report.passK.note})`);
  lines.push("");
  for (const item of report.cases) {
    lines.push(`[${item.passed ? "PASS" : "FAIL"}] ${item.id} (${item.category}) — ${item.title}`);
    for (const assertion of item.assertions) {
      lines.push(
        `    ${assertion.passed ? "ok  " : "FAIL"} ${assertion.name}${assertion.detail ? ` — ${assertion.detail}` : ""}`,
      );
    }
  }
  return lines.join("\n");
}
