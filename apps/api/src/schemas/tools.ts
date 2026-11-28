// Schemas layer — the three tool contracts (PRD 4.2).
//
// "Schema 锁死": input is validated before a handler runs, output is validated
// before it leaves the registry, and an unregistered tool name never reaches a
// handler at all (AC-31 depends on that). These schemas are the single source
// of runtime validation and TS types for the tool layer.

import { z } from "@hono/zod-openapi";

export const TeachingStageSchema = z.enum([
  "scene_priming",
  "icon_guided",
  "text_priority",
  "real_interface",
]);

export const ScriptSegmentSchema = z.object({
  text: z.string(),
  emphasis_word: z.string().optional(),
});

export const ExpectedResponseSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("repeat_word"), target: z.string() }),
  z.object({ type: z.literal("identify_from_options"), options: z.array(z.string()) }),
  z.object({ type: z.literal("free_speech") }),
  z.object({ type: z.literal("confirm"), question: z.string() }),
]);

export const FallbackLadderSchema = z.object({
  level_1: z.string(),
  level_2: z.string(),
  level_3: z.string(),
});

export const TeachingUnitSchema = z
  .object({
    unit_id: z.string(),
    scene_id: z.string(),
    stage: TeachingStageSchema,
    agent_script: z.array(ScriptSegmentSchema),
    visual_asset_refs: z.array(z.string()),
    expected_response: ExpectedResponseSchema,
    fallback_prompt: FallbackLadderSchema,
  })
  .openapi("TeachingUnit");

export const AssetSchema = z
  .object({
    asset_id: z.string(),
    asset_type: z.enum(["image", "audio_word", "audio_sentence", "ui_screenshot", "video"]),
    content_ref: z.string(),
    semantic_tags: z.array(z.string()),
    text_anchor: z.string(),
    component_tags: z.array(z.string()).optional(),
    dialect_variant: z.string().optional(),
  })
  .openapi("Asset");

// ---------------------------------------------------------------------------
// 1. search_scene_assets
// ---------------------------------------------------------------------------

export const SearchSceneAssetsInputSchema = z
  .object({
    scene_id: z.string().min(1),
    stage: TeachingStageSchema,
    target_word: z.string().min(1),
  })
  .openapi("SearchSceneAssetsInput");

export const SearchSceneAssetsOutputSchema = z
  .object({ assets: z.array(AssetSchema) })
  .openapi("SearchSceneAssetsOutput");

// ---------------------------------------------------------------------------
// 2. record_mastery_evidence
// ---------------------------------------------------------------------------

/**
 * `scene_priming` is absent from the stage enum on purpose: AC-26 says priming
 * writes nothing. Repeat is excluded upstream because it produces no evidence
 * object at all.
 *
 * `had_fallback` and `fallback_level` must agree — the batch-1 contract already
 * requires both fields, and a row where one says "no fallback" while the other
 * says "rung 2" would make every later judgement ambiguous.
 */
export const MasteryEvidenceSchema = z
  .object({
    session_id: z.string().min(1),
    stage: z.enum(["icon_guided", "text_priority", "real_interface"]),
    word: z.string().min(1),
    correct: z.boolean(),
    response_latency_ms: z.number().int().nonnegative(),
    had_fallback: z.boolean(),
    fallback_level: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
    timestamp: z.number().int().nonnegative(),
  })
  .refine((value) => value.had_fallback === value.fallback_level > 0, {
    message: "had_fallback 必须与 fallback_level 一致",
    path: ["fallback_level"],
  })
  .openapi("MasteryEvidence");

export const RecordMasteryEvidenceInputSchema = z
  .object({
    learner_id: z.string().min(1),
    evidence: MasteryEvidenceSchema,
  })
  .openapi("RecordMasteryEvidenceInput");

export const LearnerStateSummarySchema = z
  .object({
    learner_id: z.string(),
    /** Phase 1 never claims mastery. */
    mastered_words: z.array(z.string()),
    struggling_words: z.array(z.string()),
    lit_words: z.array(z.string()),
    evidence_count: z.number().int().nonnegative(),
    scene_progress: z
      .object({
        scene_id: z.string(),
        group_index: z.number().int(),
        word_index: z.number().int(),
        current_word: z.string(),
        stage: TeachingStageSchema,
      })
      .nullable(),
  })
  .openapi("LearnerStateSummary");

export const RecordMasteryEvidenceOutputSchema = z
  .object({
    learner_id: z.string(),
    state: LearnerStateSummarySchema,
  })
  .openapi("RecordMasteryEvidenceOutput");

// ---------------------------------------------------------------------------
// 3. advance_stage
// ---------------------------------------------------------------------------

/**
 * The repeat turn's outcome. `advance_stage` needs it only when leaving
 * icon_guided: follow-repeat produces no evidence, so the exit is "the turn
 * finished", decided by `shouldLeaveIconGuided` in @app/shared.
 */
export const RepeatTurnOutcomeSchema = z
  .object({
    stt_final: z.boolean(),
    learner_confirmed: z.boolean(),
    waited_ms: z.number().int().nonnegative(),
  })
  .openapi("RepeatTurnOutcome");

export const AdvanceStageInputSchema = z
  .object({
    learner_id: z.string().min(1),
    scene_id: z.string().min(1),
    /** Required when the current stage is icon_guided; ignored elsewhere. */
    repeat_turn: RepeatTurnOutcomeSchema.optional(),
  })
  .openapi("AdvanceStageInput");

export const AdvanceStageOutputSchema = z
  .object({
    learner_id: z.string(),
    scene_id: z.string(),
    stage: TeachingStageSchema,
    group_index: z.number().int(),
    word_index: z.number().int(),
    next_unit: TeachingUnitSchema.nullable(),
    /** The current word finished its real_interface unit. */
    word_complete: z.boolean(),
    group_complete: z.boolean(),
    scene_complete: z.boolean(),
    /** Present only for a legal stage transition within the same word. */
    transition: z
      .object({
        from: TeachingStageSchema,
        to: TeachingStageSchema,
        reason: z.string(),
      })
      .nullable(),
    /** Set when the word left the ladder exhausted and was marked struggling. */
    struggling_word: z.string().nullable(),
  })
  .openapi("AdvanceStageOutput");

export const ToolNameSchema = z.enum([
  "search_scene_assets",
  "record_mastery_evidence",
  "advance_stage",
]);
