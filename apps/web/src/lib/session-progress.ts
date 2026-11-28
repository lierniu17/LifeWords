// Local resume mirror (AC-24).
//
// The Bridge's `scene_progress` is the authoritative position, but batch 2
// exposes no read endpoint for it (the intended `resumePoint` helper is not
// routed). Until that endpoint exists, the client keeps the same group-boundary
// shape locally so a refresh can resume at the start of the current group —
// never mid-word (AC-24) and never from the session's first screen.
//
// The record deliberately stores the group index, not a precise word/stage
// position: that is the boundary the resume card promises.

import type { GroupIndex, TeachingStage } from "@app/shared";
import type { KeyValueStorage } from "./learner-id.ts";

export type StoredPhase =
  | "scene_select"
  | "priming"
  | "group_intro"
  | "teaching"
  | "group_complete"
  | "summary"
  | "recap"
  | "done"
  | "resume";

export interface StoredProgress {
  learnerId: string;
  sessionId: string;
  sceneId: string;
  groupIndex: GroupIndex;
  wordIndex: number;
  stage: TeachingStage;
  phase: StoredPhase;
  litWords: string[];
  strugglingWords: string[];
  endReason: "completed" | "time_limit" | "ended_early" | null;
  /** Session start (epoch ms), so a resumed session keeps its 20-minute clock. */
  startedAt: number;
  updatedAt: number;
}

export const PROGRESS_KEY_PREFIX = "lifewords.progress.v1.";

export function progressKey(learnerId: string): string {
  return `${PROGRESS_KEY_PREFIX}${learnerId}`;
}

function isGroupIndex(value: unknown): value is GroupIndex {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

/** Parse defensively: a corrupted record must fall back to "no progress", not throw. */
export function parseProgress(raw: string | null): StoredProgress | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;

  const record = parsed as Record<string, unknown>;
  if (
    typeof record.learnerId !== "string" ||
    typeof record.sessionId !== "string" ||
    typeof record.sceneId !== "string" ||
    !isGroupIndex(record.groupIndex) ||
    typeof record.wordIndex !== "number" ||
    typeof record.stage !== "string" ||
    typeof record.phase !== "string" ||
    !isStringArray(record.litWords) ||
    !isStringArray(record.strugglingWords) ||
    typeof record.startedAt !== "number" ||
    typeof record.updatedAt !== "number"
  ) {
    return null;
  }

  return parsed as StoredProgress;
}

export function loadProgress(storage: KeyValueStorage, learnerId: string): StoredProgress | null {
  return parseProgress(storage.getItem(progressKey(learnerId)));
}

export function saveProgress(storage: KeyValueStorage, progress: StoredProgress): void {
  storage.setItem(progressKey(progress.learnerId), JSON.stringify(progress));
}

export function clearProgress(storage: KeyValueStorage, learnerId: string): void {
  storage.setItem(progressKey(learnerId), "");
}
