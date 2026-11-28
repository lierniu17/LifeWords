// Hydration and the local progress mirror (AC-24).
//
// The authoritative position is the Bridge's `scene_progress`, but batch 2 has
// no read endpoint for it. Until a resume endpoint exists, the client persists
// the same shape locally. The rule that matters is preserved either way: a
// resumed session starts at the *group's* first word, never mid-word and never
// at the scene picker.

import { assessSessionDuration } from "@app/shared";
import type { KeyValueStorage } from "./learner-id.ts";
import { initialState, type SessionEngineState } from "./session-engine-types.ts";
import { loadProgress, type StoredProgress } from "./session-progress.ts";

export function toStoredProgress(
  state: SessionEngineState,
  learnerId: string,
  now: number,
): StoredProgress {
  return {
    learnerId,
    sessionId: state.sessionId ?? "",
    sceneId: state.sceneId,
    groupIndex: state.groupIndex,
    wordIndex: state.wordIndex,
    stage: state.stage,
    phase: state.phase,
    litWords: state.litWords,
    strugglingWords: state.strugglingWords,
    endReason: state.endReason,
    startedAt: state.startedAt ?? now,
    updatedAt: now,
  };
}

export function shouldPersist(state: SessionEngineState): boolean {
  return state.phase !== "scene_select" && state.sessionId !== null;
}

export function hydrateState(
  storage: KeyValueStorage,
  learnerId: string,
  now: number,
): SessionEngineState {
  const stored = loadProgress(storage, learnerId);
  if (!stored || stored.sessionId.length === 0) return initialState(now);

  const base = initialState(now);
  const common: SessionEngineState = {
    ...base,
    sceneId: stored.sceneId,
    sessionId: stored.sessionId,
    startedAt: stored.startedAt,
    groupIndex: stored.groupIndex,
    litWords: stored.litWords,
    strugglingWords: stored.strugglingWords,
    endReason: stored.endReason,
  };

  if (stored.phase === "done") {
    return { ...common, phase: "done", summaryStep: "grid" };
  }
  if (stored.phase === "summary" || stored.phase === "recap") {
    return {
      ...common,
      phase: stored.phase === "recap" ? "recap" : "summary",
      summaryStep: stored.phase === "recap" ? "recap" : "grid",
    };
  }
  if (stored.phase === "scene_select") return base;

  // Everything else resumes at the group boundary (AC-24).
  return {
    ...common,
    phase: "resume",
    wordIndex: 0,
    stage: "icon_guided",
  };
}

/** Whether the 20-minute cap (AC-22) has been reached. */
export function sessionLimitReached(startedAt: number | null, now: number): boolean {
  if (startedAt === null) return false;
  return !assessSessionDuration(Math.max(0, now - startedAt)).allowed;
}
