// Tool 3 — advance_stage (PRD 4.2 / AC-5 / AC-16 / AC-31).
//
// This is the tool the evaluation trace watches most closely: it may advance
// a STAGE only after the unit's verification passed. The gate uses the shared
// `isUnitVerified` lookup, never a local re-implementation.
//
// Two exits do not require verification, and both are explicit:
//   * scene_priming -> icon_guided is the entry transition;
//   * icon_guided -> text_priority requires the repeat turn to be OVER (STT
//     final / learner confirmed / 15s cap), decided by the shared
//     `shouldLeaveIconGuided`. Repeat produces no evidence by design, so that
//     turn-end rule — not isUnitVerified — is this stage's exit condition.
//
// The one word-level exception is AC-16: when the fallback ladder is exhausted
// (rung 3 tried and still wrong), the word is marked struggling and the group
// moves on. That is a WORD rollover, not a stage advance, and the output says
// so via `struggling_word`.

import {
  buildTeachingUnit,
  isUnitVerified,
  type MasteryEvidence,
  shouldLeaveIconGuided,
  type TeachingStage,
  transitionStage,
  WORD_GROUPS,
  wordAt,
} from "@app/shared";
import type { z } from "zod";
import { listEvidenceForWordStage } from "../../repositories/mastery-evidence-repository.ts";
import {
  ensureSceneProgress,
  findSceneProgress,
  type SceneProgressRecord,
  saveSceneProgress,
} from "../../repositories/scene-progress-repository.ts";
import type { AdvanceStageInputSchema, AdvanceStageOutputSchema } from "../../schemas/tools.ts";
import type { ToolContext, ToolResult } from "./types.ts";

type Input = z.infer<typeof AdvanceStageInputSchema>;
type Output = z.infer<typeof AdvanceStageOutputSchema>;

function verified(attempts: readonly MasteryEvidence[]): boolean {
  return isUnitVerified(
    attempts.map((attempt) => ({
      correct: attempt.correct,
      had_fallback: attempt.had_fallback,
    })),
  );
}

/** Rung 3 was the last attempt and it was wrong: the ladder is exhausted. */
function ladderExhausted(attempts: readonly MasteryEvidence[]): boolean {
  const last = attempts[attempts.length - 1];
  return Boolean(last && last.fallback_level === 3 && !last.correct);
}

interface Rollover {
  groupIndex: number;
  wordIndex: number;
  groupComplete: boolean;
  sceneComplete: boolean;
}

function nextWordLocation(progress: SceneProgressRecord): Rollover | null {
  const group = WORD_GROUPS.find((entry) => entry.group_index === progress.group_index);
  if (!group) return null;

  if (progress.word_index + 1 < group.words.length) {
    return {
      groupIndex: progress.group_index,
      wordIndex: progress.word_index + 1,
      groupComplete: false,
      sceneComplete: false,
    };
  }

  const nextGroup = WORD_GROUPS.find((entry) => entry.group_index === progress.group_index + 1);
  if (nextGroup) {
    return {
      groupIndex: nextGroup.group_index,
      wordIndex: 0,
      groupComplete: true,
      sceneComplete: false,
    };
  }

  return {
    groupIndex: progress.group_index,
    wordIndex: progress.word_index,
    groupComplete: true,
    sceneComplete: true,
  };
}

export async function advanceStage(input: Input, ctx: ToolContext): Promise<ToolResult<Output>> {
  const now = ctx.now?.() ?? new Date();
  let progress = await findSceneProgress(ctx.db, input.learner_id, input.scene_id);

  if (!progress) {
    const first = wordAt({ groupIndex: 1, wordIndex: 0 });
    if (!first) {
      return { ok: false, error: { code: "progress_missing", message: "没有可用的教学内容" } };
    }
    progress = await ensureSceneProgress(ctx.db, {
      learnerId: input.learner_id,
      sceneId: input.scene_id,
      groupIndex: 1,
      wordIndex: 0,
      currentWord: first.word,
      stage: "scene_priming",
    });
  }

  const from = progress.stage;

  if (from === "scene_priming") {
    const transition = transitionStage(from, "icon_guided");
    if (!transition.ok) {
      return { ok: false, error: { code: "illegal_transition", message: transition.reason } };
    }
    return saveAndRespond(ctx, progress, "icon_guided", transition.reason, now, {
      wordComplete: false,
      groupComplete: false,
      sceneComplete: false,
      strugglingWord: null,
    });
  }

  if (from === "icon_guided") {
    // Follow-repeat has no correctness evidence, so its exit is "the turn is
    // over" (STT final / learner confirmed / 15s cap), never isUnitVerified.
    const outcome = input.repeat_turn;
    if (!outcome) {
      return {
        ok: false,
        error: {
          code: "repeat_turn_not_finished",
          message: "跟读轮尚未结束，不能进入文字优先阶段",
        },
      };
    }
    const decision = shouldLeaveIconGuided({
      sttFinal: outcome.stt_final,
      learnerConfirmed: outcome.learner_confirmed,
      waitedMs: outcome.waited_ms,
    });
    if (!decision.leave) {
      return {
        ok: false,
        error: {
          code: "repeat_turn_not_finished",
          message: "跟读轮尚未结束，不能进入文字优先阶段",
        },
      };
    }

    const transition = transitionStage(from, "text_priority");
    if (!transition.ok) {
      return { ok: false, error: { code: "illegal_transition", message: transition.reason } };
    }
    return saveAndRespond(ctx, progress, "text_priority", transition.reason, now, {
      wordComplete: false,
      groupComplete: false,
      sceneComplete: false,
      strugglingWord: null,
    });
  }

  const attempts = await listEvidenceForWordStage(
    ctx.db,
    input.learner_id,
    progress.current_word,
    from,
  );

  if (from === "text_priority" && verified(attempts)) {
    const transition = transitionStage(from, "real_interface");
    if (!transition.ok) {
      return { ok: false, error: { code: "illegal_transition", message: transition.reason } };
    }
    return saveAndRespond(ctx, progress, "real_interface", transition.reason, now, {
      wordComplete: false,
      groupComplete: false,
      sceneComplete: false,
      strugglingWord: null,
    });
  }

  const exhausted = ladderExhausted(attempts);
  if (from === "real_interface" && verified(attempts)) {
    return rollover(ctx, progress, null);
  }
  if (exhausted) {
    return rollover(ctx, progress, progress.current_word);
  }

  return {
    ok: false,
    error: {
      code: "verification_not_passed",
      message: `能力验证尚未通过：${progress.current_word}（${from}）`,
    },
  };
}

async function rollover(
  ctx: ToolContext,
  progress: SceneProgressRecord,
  strugglingWord: string | null,
): Promise<ToolResult<Output>> {
  const next = nextWordLocation(progress);
  if (!next) {
    return { ok: false, error: { code: "progress_missing", message: "场景进度损坏" } };
  }

  if (next.sceneComplete) {
    return {
      ok: true,
      value: {
        learner_id: progress.learner_id,
        scene_id: progress.scene_id,
        stage: progress.stage,
        group_index: progress.group_index,
        word_index: progress.word_index,
        next_unit: null,
        word_complete: true,
        group_complete: true,
        scene_complete: true,
        transition: null,
        struggling_word: strugglingWord,
      },
    };
  }

  const word = wordAt({ groupIndex: next.groupIndex, wordIndex: next.wordIndex });
  if (!word) {
    return { ok: false, error: { code: "progress_missing", message: "下一个字不存在" } };
  }

  await saveSceneProgress(ctx.db, {
    learnerId: progress.learner_id,
    sceneId: progress.scene_id,
    groupIndex: next.groupIndex,
    wordIndex: next.wordIndex,
    currentWord: word.word,
    stage: "icon_guided",
  });

  return {
    ok: true,
    value: {
      learner_id: progress.learner_id,
      scene_id: progress.scene_id,
      stage: "icon_guided",
      group_index: next.groupIndex,
      word_index: next.wordIndex,
      next_unit: buildTeachingUnit(progress.scene_id, next, "icon_guided"),
      word_complete: true,
      group_complete: next.groupComplete,
      scene_complete: false,
      transition: null,
      struggling_word: strugglingWord,
    },
  };
}

interface Flags {
  wordComplete: boolean;
  groupComplete: boolean;
  sceneComplete: boolean;
  strugglingWord: string | null;
}

async function saveAndRespond(
  ctx: ToolContext,
  progress: SceneProgressRecord,
  to: TeachingStage,
  reason: string,
  _now: Date,
  flags: Flags,
): Promise<ToolResult<Output>> {
  await saveSceneProgress(ctx.db, {
    learnerId: progress.learner_id,
    sceneId: progress.scene_id,
    groupIndex: progress.group_index,
    wordIndex: progress.word_index,
    currentWord: progress.current_word,
    stage: to,
  });

  return {
    ok: true,
    value: {
      learner_id: progress.learner_id,
      scene_id: progress.scene_id,
      stage: to,
      group_index: progress.group_index,
      word_index: progress.word_index,
      next_unit: buildTeachingUnit(
        progress.scene_id,
        { groupIndex: progress.group_index, wordIndex: progress.word_index },
        to,
      ),
      word_complete: flags.wordComplete,
      group_complete: flags.groupComplete,
      scene_complete: flags.sceneComplete,
      transition: { from: progress.stage, to, reason },
      struggling_word: flags.strugglingWord,
    },
  };
}
