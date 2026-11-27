// Stage transitions — a pure lookup table (AC-5, ADR 0002).
//
// The LLM never decides that a stage is done. It reports intent; this function
// decides whether the transition is legal. Same input always yields the same
// answer, which is what makes the whole teaching rhythm testable.
//
// Legal moves:
//   scene_priming -> icon_guided                       (entry, once)
//   icon_guided   -> text_priority                     (advance)
//   text_priority -> real_interface                    (advance)
//   any teaching stage -> icon_guided at fallback 3    (the only regression)
//
// Everything else is rejected: no skipping, no regressing to a finished stage.

import type { FallbackLevelOrNone, TeachingStage } from "./types.ts";

export const STAGE_ORDER: readonly TeachingStage[] = [
  "scene_priming",
  "icon_guided",
  "text_priority",
  "real_interface",
];

export type StageTransitionRejection =
  | "unknown_stage"
  | "same_stage"
  | "skips_stage"
  | "regresses_without_fallback"
  | "illegal_entry";

export type StageTransition =
  | {
      ok: true;
      from: TeachingStage;
      to: TeachingStage;
      reason: "entry" | "advance" | "fallback_level_3";
    }
  | {
      ok: false;
      from: TeachingStage;
      to: TeachingStage;
      reason: StageTransitionRejection;
    };

export interface StageTransitionContext {
  /** The fallback rung active for this attempt, if any. */
  fallbackLevel?: FallbackLevelOrNone;
}

export function isTeachingStage(value: string): value is TeachingStage {
  return (STAGE_ORDER as readonly string[]).includes(value);
}

export function stageRank(stage: TeachingStage): number {
  return STAGE_ORDER.indexOf(stage);
}

/** The stage that legally follows `stage`, or null at the end of the ladder. */
export function nextStage(stage: TeachingStage): TeachingStage | null {
  const next = STAGE_ORDER[stageRank(stage) + 1];
  return next ?? null;
}

export function transitionStage(
  from: TeachingStage,
  to: TeachingStage,
  context: StageTransitionContext = {},
): StageTransition {
  if (!isTeachingStage(from) || !isTeachingStage(to)) {
    return { ok: false, from, to, reason: "unknown_stage" };
  }

  if (from === to) {
    return { ok: false, from, to, reason: "same_stage" };
  }

  // Fallback rung 3 restores the icon, which means going back to the
  // icon_guided presentation. It is the ONE permitted regression (AC-5).
  if (context.fallbackLevel === 3 && to === "icon_guided" && from !== "scene_priming") {
    return { ok: true, from, to, reason: "fallback_level_3" };
  }

  if (from === "scene_priming") {
    return to === "icon_guided"
      ? { ok: true, from, to, reason: "entry" }
      : { ok: false, from, to, reason: "illegal_entry" };
  }

  const fromRank = stageRank(from);
  const toRank = stageRank(to);

  if (toRank < fromRank) {
    // Backwards moves are only reachable through the fallback branch above.
    return { ok: false, from, to, reason: "regresses_without_fallback" };
  }
  if (toRank > fromRank + 1) {
    return { ok: false, from, to, reason: "skips_stage" };
  }
  return { ok: true, from, to, reason: "advance" };
}
