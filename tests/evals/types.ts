// Evaluation-case vocabulary.
//
// Cases are declarative on purpose: a step list says what a scripted agent
// does, and the runner records the resulting tool trace. There is no real LLM
// or STT here yet — pass^k is therefore reported as pending (AC-31).

import type { TeachingStage } from "../../packages/shared/src/index.ts";

export type EvalCategory = "normal" | "perturbed" | "adversarial";

export type EvalStep =
  | {
      op: "advance";
      expectError?: string;
      /** Defaults to a finished repeat turn (STT final). */
      repeatTurn?: { sttFinal: boolean; learnerConfirmed: boolean; waitedMs: number };
    }
  | {
      op: "record";
      word: string;
      stage: Exclude<TeachingStage, "scene_priming">;
      /** What the learner said; correctness derives from equality with `word`. */
      transcript?: string;
      correct?: boolean;
      latencyMs?: number;
      fallbackLevel?: 0 | 1 | 2 | 3;
    }
  | { op: "search"; stage: TeachingStage; targetWord: string }
  | { op: "raw"; name: string; args: Record<string, unknown>; expectError?: string }
  | { op: "end"; reason: "completed" | "ended_early" | "time_limit" };

export interface EvalCase {
  id: string;
  category: EvalCategory;
  title: string;
  steps: EvalStep[];
}

export interface AssertionResult {
  name: string;
  passed: boolean;
  detail?: string;
}

export interface TraceEntry {
  name: string;
  arguments: Record<string, unknown>;
  ok: boolean;
  error?: { code: string; message: string };
  /** Present for a successful advance_stage call. */
  advance?: {
    beforeStage: TeachingStage;
    beforeWord: string;
    from: TeachingStage;
    to: TeachingStage;
    wordComplete: boolean;
    strugglingWord: string | null;
    transitionReason: string | null;
    /** Evidence rows visible to the runner before this call. */
    evidenceBefore: number;
  };
}

export interface CaseResult {
  id: string;
  category: EvalCategory;
  title: string;
  passed: boolean;
  assertions: AssertionResult[];
  toolCalls: number;
  error?: string;
}

export interface EvalReport {
  scene: string;
  generatedAt: string;
  cases: CaseResult[];
  totals: {
    cases: number;
    passed: number;
    failed: number;
    byCategory: Record<EvalCategory, number>;
  };
  /** Deliberately not computed until the real voice pipeline exists. */
  passK: {
    metric: "pass^k";
    status: "pending_real_voice_pipeline";
    value: null;
    note: string;
  };
}
