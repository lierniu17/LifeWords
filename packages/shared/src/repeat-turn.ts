// The icon_guided exit rule — a pure lookup, like every other judgement.
//
// Follow-repeat never judges correctness (AC-9): it produces no evidence, no
// fallback and no lit word. But the stage still needs an exit condition, or the
// only way out would be an external side effect. The exit is "the repeat turn
// is over", in one of three ways:
//
//   1. STT emitted a final transcript (the content is irrelevant);
//   2. the repeat window closed (8s of silence or the manual ▶ control);
//   3. no input at all for the 15-second cap.
//
// Nothing here looks at what was said. A perfect reading, noise and silence all
// produce the same decision shape; only the trigger differs, and only for
// diagnostics.

import { MAX_TURN_WAIT_MS } from "./turn-taking.ts";

export type RepeatTurnEndReason = "stt_final" | "learner_confirmed" | "silence_timeout";

export interface RepeatTurnOutcome {
  /** The STT produced a final result for this repeat turn. */
  sttFinal: boolean;
  /** The learner explicitly confirmed they finished reading. */
  learnerConfirmed: boolean;
  /** How long the turn has been waiting. */
  waitedMs: number;
}

export type IconGuidedExit =
  | { leave: true; reason: RepeatTurnEndReason }
  | { leave: false; reason: "turn_in_progress" };

/**
 * Whether the repeat turn is over, so icon_guided may advance.
 *
 * Precedence is deterministic and diagnostic only: an explicit confirmation,
 * then an STT final, then the wait cap. The turn has no "wrong" outcome.
 */
export function shouldLeaveIconGuided(outcome: RepeatTurnOutcome): IconGuidedExit {
  if (outcome.learnerConfirmed) return { leave: true, reason: "learner_confirmed" };
  if (outcome.sttFinal) return { leave: true, reason: "stt_final" };
  if (outcome.waitedMs >= MAX_TURN_WAIT_MS) return { leave: true, reason: "silence_timeout" };
  return { leave: false, reason: "turn_in_progress" };
}
