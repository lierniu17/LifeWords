// State and action shapes for the session orchestrator.
//
// Split from the reducer only to keep every file under the repo's 500-line
// limit; the types are the contract the page and modules share.

import {
  type AgentEvent,
  type FallbackLevelOrNone,
  type GroupIndex,
  PHONE_CALL_SCENE_ID,
  type TeachingStage,
} from "@app/shared";

export type SessionPhase =
  | "scene_select"
  | "resume"
  | "priming"
  | "group_intro"
  | "teaching"
  | "group_complete"
  | "summary"
  | "recap"
  | "done";

export type TeachingView = "main" | "feedback" | "word_complete" | "struggling" | "confirm";

export type SessionEndReason = "completed" | "time_limit" | "ended_early" | null;

export type SummaryStep = "intro" | "grid" | "recap";

export type TeachingOnlyStage = Exclude<TeachingStage, "scene_priming">;

export interface EngineAttempt {
  correct: boolean;
  had_fallback: boolean;
  response_latency_ms: number;
}

export interface SessionEngineState {
  phase: SessionPhase;
  sceneId: string;
  sessionId: string | null;
  startedAt: number | null;
  groupIndex: GroupIndex;
  wordIndex: number;
  /** Only the three teaching stages; scene_priming has its own phase. */
  stage: TeachingOnlyStage;
  fallbackLevel: FallbackLevelOrNone;
  /** Unmatched spoken answers in a row on this prompt (AC-17). */
  consecutiveMisses: number;
  attempts: EngineAttempt[];
  litWords: string[];
  strugglingWords: string[];
  wrapUpRequested: boolean;
  endReason: SessionEndReason;
  view: TeachingView;
  /** Set when a verified attempt should move to the next stage after feedback. */
  pendingStage: TeachingOnlyStage | null;
  /** Unmatched transcript waiting for the learner to confirm it. */
  pendingTranscript: string | null;
  /** Speech transcript from the last voice turn, for the confirm card. */
  lastTranscript: string | null;
  /** Priming script delivered by the SSE `content` event. */
  primingText: string | null;
  summaryStep: SummaryStep;
  promptAt: number;
}

export type SessionAction =
  | {
      type: "startSession";
      sessionId: string;
      sceneId: string;
      now: number;
      resumeGroup?: GroupIndex;
    }
  | {
      type: "reconcileProgress";
      groupIndex: GroupIndex;
      litWords?: string[];
      strugglingWords?: string[];
    }
  | { type: "primingDone"; now: number }
  | { type: "startGroup"; now: number }
  | { type: "repeatDone"; now: number }
  | { type: "select"; word: string; now: number }
  | { type: "voiceAnswer"; transcript: string; confidence: number; now: number }
  | { type: "confirmAnswer"; accepted: boolean; now: number }
  | { type: "feedbackDone"; now: number }
  | { type: "continueAfterWord"; now: number }
  | { type: "continueAfterStruggling"; now: number }
  | { type: "continueAfterGroup"; now: number }
  | { type: "wrapUp"; now: number }
  | { type: "fatigue"; now: number }
  | { type: "showSummary"; litWords?: string[]; now: number }
  | { type: "showGrid" }
  | { type: "showRecap" }
  | { type: "recapDone" }
  | { type: "resume"; groupIndex: GroupIndex; now: number }
  | { type: "reset"; now: number }
  | { type: "event"; event: AgentEvent; now: number };

export function initialState(now: number): SessionEngineState {
  return {
    phase: "scene_select",
    sceneId: PHONE_CALL_SCENE_ID,
    sessionId: null,
    startedAt: null,
    groupIndex: 1,
    wordIndex: 0,
    stage: "icon_guided",
    fallbackLevel: 0,
    consecutiveMisses: 0,
    attempts: [],
    litWords: [],
    strugglingWords: [],
    wrapUpRequested: false,
    endReason: null,
    view: "main",
    pendingStage: null,
    pendingTranscript: null,
    lastTranscript: null,
    primingText: null,
    summaryStep: "intro",
    promptAt: now,
  };
}
