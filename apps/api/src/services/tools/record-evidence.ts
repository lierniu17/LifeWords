// Tool 2 — record_mastery_evidence (PRD 4.2 / AC-26).
//
// Writes ONE append-only evidence row and returns a LearnerState summary. The
// teaching judgements (lit / struggling) come from @app/shared; this handler
// never re-derives them.
//
// Rejections are deliberate:
//   * the session must exist and belong to the claimed learner (partition key);
//   * `scene_priming` produces no evidence (chema rejects it before we get here);
//   * the word must belong to the phase-1 content set.

import { groupForWord, litWordsFromEvidence, strugglingWordsFromEvidence } from "@app/shared";
import type { z } from "zod";
import {
  appendEvidence,
  listEvidenceBySession,
} from "../../repositories/mastery-evidence-repository.ts";
import { findSceneProgress } from "../../repositories/scene-progress-repository.ts";
import { findSession } from "../../repositories/session-repository.ts";
import type {
  RecordMasteryEvidenceInputSchema,
  RecordMasteryEvidenceOutputSchema,
} from "../../schemas/tools.ts";
import { recordFallbackLevel } from "../telemetry-service.ts";
import type { ToolContext, ToolResult } from "./types.ts";

type Input = z.infer<typeof RecordMasteryEvidenceInputSchema>;
type Output = z.infer<typeof RecordMasteryEvidenceOutputSchema>;

export async function recordMasteryEvidence(
  input: Input,
  ctx: ToolContext,
): Promise<ToolResult<Output>> {
  const session = await findSession(ctx.db, input.evidence.session_id);
  if (!session) {
    return {
      ok: false,
      error: { code: "session_not_found", message: `会话不存在：${input.evidence.session_id}` },
    };
  }
  if (session.learner_id !== input.learner_id) {
    return {
      ok: false,
      error: {
        code: "learner_session_mismatch",
        message: "该会话不属于这个学习者",
      },
    };
  }
  if (!groupForWord(input.evidence.word)) {
    return {
      ok: false,
      error: { code: "unknown_word", message: `不在本场景的目标字里：${input.evidence.word}` },
    };
  }

  await appendEvidence(ctx.db, {
    ...input.evidence,
    learner_id: input.learner_id,
    scene_id: session.scene_id,
  });

  if (input.evidence.had_fallback) {
    await recordFallbackLevel(ctx.db, {
      sessionId: session.session_id,
      learnerId: input.learner_id,
      level: input.evidence.fallback_level,
      word: input.evidence.word,
      stage: input.evidence.stage,
    });
  }

  const evidence = await listEvidenceBySession(ctx.db, session.session_id);
  const progress = await findSceneProgress(ctx.db, input.learner_id, session.scene_id);

  return {
    ok: true,
    value: {
      learner_id: input.learner_id,
      state: {
        learner_id: input.learner_id,
        // Phase 1 never claims mastery (CONTEXT.md).
        mastered_words: [],
        struggling_words: strugglingWordsFromEvidence(evidence),
        lit_words: litWordsFromEvidence(evidence),
        evidence_count: evidence.length,
        scene_progress: progress
          ? {
              scene_id: progress.scene_id,
              group_index: progress.group_index,
              word_index: progress.word_index,
              current_word: progress.current_word,
              stage: progress.stage,
            }
          : null,
      },
    },
  };
}
