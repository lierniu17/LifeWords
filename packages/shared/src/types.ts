// Cross-tier contract types.
//
// Everything here is imported by BOTH apps/web and apps/api. Admission rule:
// a shape belongs here only if both tiers need it. Web-only view models stay in
// apps/web; database row types stay in apps/api.
//
// No runtime dependencies, no React, no node builtins — this module must remain
// usable from a browser bundle and from Node.

/** The four stages a scene moves through. `scene_priming` teaches no words. */
export type TeachingStage = "scene_priming" | "icon_guided" | "text_priority" | "real_interface";

/** One of the four word groups in the phone-call scene (PRD 13.4 / AC-6). */
export type GroupIndex = 1 | 2 | 3 | 4;

/** The three fallback rungs. 0 means "no fallback active". */
export type FallbackLevel = 1 | 2 | 3;
export type FallbackLevelOrNone = FallbackLevel | 0;

export interface TargetWord {
  word: string;
  /** Global frequency rank; used for scheduling priority in later phases. */
  frequency_rank: number;
  /** Component decomposition, e.g. ["女", "马"]. Reserved for phase 2. */
  component_tags: string[];
}

export interface OperationStep {
  step_id: string;
  /** The visual target (icon / button) the learner has to find. */
  visual_target: string;
  /** The text-recognition target bound to that step. */
  text_target: string;
}

export interface SubScene {
  sub_scene_id: string;
  label: string;
}

export interface Analogy {
  scene_id: string;
  note: string;
}

export interface MasteryCriterion {
  /** A teaching unit exits after this many consecutive correct selections. */
  consecutiveCorrect: number;
  /** The last selection must not have triggered a fallback. */
  lastAttemptWithoutFallback: boolean;
  /** Lit only when latency is strictly below this many ms. */
  litLatencyMs: number;
}

export interface Scene {
  scene_id: string;
  life_context: "phone_call" | "market" | "bus" | "hospital" | "wechat" | "settings";
  prerequisite_scenes: string[];
  target_words: TargetWord[];
  operation_steps?: OperationStep[];
  mastery_criteria: MasteryCriterion;
  /** Non-literacy prerequisites (having used a phone to call someone, etc.). */
  life_experience_prerequisites: string[];
  sub_scene_decomposition?: SubScene[];
  parallel_scene_analogies?: Analogy[];
}

export interface ScriptSegment {
  text: string;
  /** The target word this sentence emphasises. */
  emphasis_word?: string;
}

export type ExpectedResponse =
  | { type: "repeat_word"; target: string }
  | { type: "identify_from_options"; options: string[] }
  | { type: "free_speech" }
  | { type: "confirm"; question: string };

export interface FallbackLadder {
  level_1: string;
  level_2: string;
  level_3: string;
}

export interface TeachingUnit {
  unit_id: string;
  scene_id: string;
  stage: TeachingStage;
  /** Split into sentences so TTS can stream. */
  agent_script: ScriptSegment[];
  visual_asset_refs: string[];
  expected_response: ExpectedResponse;
  fallback_prompt: FallbackLadder;
}

export interface Asset {
  asset_id: string;
  asset_type: "image" | "audio_word" | "audio_sentence" | "ui_screenshot" | "video";
  content_ref: string;
  /** Semantic tags for phase-2 vector retrieval. */
  semantic_tags: string[];
  /** The target word / phrase this asset is bound to. */
  text_anchor: string;
  component_tags?: string[];
  /** Reserved for dialect variants. */
  dialect_variant?: string;
}

/**
 * One judged practice record.
 *
 * ADR 0002: the LLM does not decide mastery; it emits intent, and this record
 * plus the pure functions that read it decide everything. Evidence is
 * append-only.
 */
export interface MasteryEvidence {
  session_id: string;
  stage: TeachingStage;
  word: string;
  /** Whether the selection matched the target. */
  correct: boolean;
  response_latency_ms: number;
  /** Whether a fallback rung was active for this attempt. */
  had_fallback: boolean;
  /** Which rung; 0 when none. */
  fallback_level: FallbackLevelOrNone;
  /** epoch ms */
  timestamp: number;
}

export type EmotionalSignal = "neutral" | "engaged" | "frustrated" | "tired";

export type UserChoiceKind = "selected_scene" | "completed" | "ended_early" | "time_limit";

export interface SessionSummary {
  session_id: string;
  /** epoch ms at session end */
  date: number;
  visited_scenes: string[];
  struggling_words: string[];
  fallback_count: number;
  user_choice: UserChoiceKind;
  emotional_signal: EmotionalSignal;
  /** Phase 1 never claims mastery, so this is always []. */
  words_mastered: string[];
}

export type SessionStatus = "priming" | "teaching" | "group_complete" | "summary" | "paused";

/**
 * The SSE event vocabulary. Every event carries an `id` so a reconnect can
 * resume with Last-Event-ID and dedupe (AC-23, batch 2).
 */
export type AgentEvent =
  | { id: string; type: "thinking"; at: number; text: string }
  | {
      id: string;
      type: "tool_call";
      at: number;
      name: string;
      arguments: Record<string, unknown>;
    }
  | {
      id: string;
      type: "tool_result";
      at: number;
      name: string;
      ok: boolean;
      payload: unknown;
    }
  | { id: string; type: "content"; at: number; text: string; emphasis_word?: string }
  | { id: string; type: "status"; at: number; state: SessionStatus }
  | { id: string; type: "done"; at: number; lit_words: string[] };

/**
 * Client-visible session state as a discriminated union, so every renderer
 * exhaustively handles every phase and adding a phase is a compile error.
 */
export type SessionUIState =
  | { phase: "scene_select" }
  | { phase: "scene_priming"; scene_id: string; group_index: GroupIndex }
  | {
      phase: "teaching";
      scene_id: string;
      group_index: GroupIndex;
      stage: TeachingStage;
      unit_id: string;
      fallback_level: FallbackLevelOrNone;
      lit_words: string[];
    }
  | {
      phase: "group_complete";
      scene_id: string;
      group_index: GroupIndex;
      lit_words: string[];
    }
  | { phase: "session_summary"; lit_words: string[] }
  | { phase: "paused"; reason: "network" | "stt_unavailable" | "tts_unavailable" };

/** Distractor sources for one target word (ADR 0003: similar form / homophone). */
export interface DistractorPool {
  similar_form: string[];
  homophone: string[];
}

export interface WordGroup {
  group_index: GroupIndex;
  words: TargetWord[];
  /** Keyed by target word; every word in `words` must have an entry. */
  distractors: Record<string, DistractorPool>;
}

/** Uniform error body for every non-2xx API response. */
export interface ApiError {
  error: string;
  /** Present only for validation failures, keyed by field name. */
  fields?: Record<string, string>;
}
