// Content definition for the one phase-1 scene: an incoming phone call.
//
// AC-6 fixes the four groups and their order. The frequency ranks and component
// tags are placeholders good enough to exercise scheduling and phase-2
// aggregation; they are content, not logic, so changing them does not touch a
// single function.
//
// Distractor pools are curated, not generated (ADR 0003, spec risk three):
// similar form matters most, homophones are a second source. A pool must be
// able to fill a four-option set with the target — content.test.ts enforces it.

import { buildCandidates } from "./candidates.ts";
import type {
  DistractorPool,
  Scene,
  ScriptSegment,
  TargetWord,
  TeachingStage,
  TeachingUnit,
  WordGroup,
} from "./types.ts";
import { LIT_LATENCY_MS, VERIFICATION_RULES } from "./verification.ts";

export const PHONE_CALL_SCENE_ID = "phone_call_incoming";

function word(value: string, frequencyRank: number, componentTags: string[]): TargetWord {
  return { word: value, frequency_rank: frequencyRank, component_tags: componentTags };
}

export const WORD_GROUPS: readonly WordGroup[] = [
  {
    group_index: 1,
    words: [
      word("谁", 120, ["讠", "隹"]),
      word("妈", 350, ["女", "马"]),
      word("家", 90, ["宀", "豕"]),
    ],
    distractors: {
      谁: { similar_form: ["准", "维", "淮", "难"], homophone: [] },
      妈: { similar_form: ["码", "玛"], homophone: ["麻", "马", "骂"] },
      家: { similar_form: ["冢", "塚", "蒙"], homophone: ["加", "佳", "嘉"] },
    },
  },
  {
    group_index: 2,
    words: [
      word("接", 420, ["扌", "妾"]),
      word("喂", 1500, ["口", "畏"]),
      word("听", 260, ["口", "斤"]),
      word("说", 110, ["讠", "兑"]),
    ],
    distractors: {
      接: { similar_form: ["按", "拉"], homophone: ["街", "揭", "阶"] },
      喂: { similar_form: ["偎", "猥"], homophone: ["位", "未", "味"] },
      听: { similar_form: ["厅", "折"], homophone: ["停", "庭", "亭"] },
      说: { similar_form: ["悦", "脱", "税"], homophone: ["硕", "烁"] },
    },
  },
  {
    group_index: 3,
    words: [
      word("打", 140, ["扌", "丁"]),
      word("电", 300, ["电"]),
      word("话", 200, ["讠", "舌"]),
      word("通", 380, ["辶", "甬"]),
    ],
    distractors: {
      打: { similar_form: ["扎", "扒"], homophone: ["大", "搭", "答"] },
      电: { similar_form: ["申", "由", "甲"], homophone: ["店", "垫", "甸"] },
      话: { similar_form: ["活", "括"], homophone: ["画", "化", "划"] },
      通: { similar_form: ["痛", "桶", "捅"], homophone: ["同", "铜", "童"] },
    },
  },
  {
    group_index: 4,
    words: [
      word("挂", 900, ["扌", "圭"]),
      word("断", 700, ["斤", "米"]),
      word("时", 80, ["日", "寸"]),
      word("回", 100, ["囗", "口"]),
    ],
    distractors: {
      挂: { similar_form: ["桂", "娃", "硅"], homophone: ["卦", "褂", "刮"] },
      断: { similar_form: ["继", "绽"], homophone: ["段", "锻", "缎"] },
      时: { similar_form: ["付", "讨", "村"], homophone: ["十", "实", "石"] },
      回: { similar_form: ["困", "囚", "园"], homophone: ["会", "汇", "绘"] },
    },
  },
];

/** All 15 target words, in teaching order. Derived so the two cannot disagree. */
export const TARGET_WORDS: readonly TargetWord[] = WORD_GROUPS.flatMap((group) => group.words);

export const SCENE_DEFINITION: Scene = {
  scene_id: PHONE_CALL_SCENE_ID,
  life_context: "phone_call",
  prerequisite_scenes: [],
  target_words: [...TARGET_WORDS],
  mastery_criteria: {
    consecutiveCorrect: VERIFICATION_RULES.consecutiveCorrect,
    lastAttemptWithoutFallback: VERIFICATION_RULES.lastAttemptWithoutFallback,
    litLatencyMs: LIT_LATENCY_MS,
  },
  life_experience_prerequisites: ["用过手机接电话", "知道电话响的时候要接起来"],
};

export function groupForWord(target: string): WordGroup | undefined {
  return WORD_GROUPS.find((group) => group.words.some((entry) => entry.word === target));
}

export function distractorPoolFor(target: string): DistractorPool | undefined {
  return groupForWord(target)?.distractors[target];
}

/**
 * Spoken scene names (PRD F02: tap OR say the scene name).
 *
 * This lives beside the scene definition because the phrases are content, not
 * logic. Matching is deliberately generous: a learner who says "我要打电话"
 * or "接电话" is choosing the same scene, and the endpoint never has to guess.
 */
const SCENE_INTENT_PHRASES: Readonly<Record<string, readonly string[]>> = {
  [PHONE_CALL_SCENE_ID]: ["打电话", "接电话", "电话"],
};

/** Resolve a transcript to a scene id, or null when nothing matches. */
export function matchSceneIntent(transcript: string): string | null {
  const normalized = transcript.trim();
  if (normalized.length === 0) return null;
  for (const [sceneId, phrases] of Object.entries(SCENE_INTENT_PHRASES)) {
    if (phrases.some((phrase) => normalized.includes(phrase))) return sceneId;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Teaching units
// ---------------------------------------------------------------------------
//
// Deterministic content builders. They live here rather than in a service
// because the browser and the Bridge must render the same unit from the same
// identifiers, and because `advance_stage` needs a unit to return. No teaching
// judgement happens here — only script and asset lookup.

/** Asset ids referenced by `TeachingUnit.visual_asset_refs` (see asset catalog). */
export function wordAssetIds(word: string): string[] {
  return [`asset_image_word_${word}`, `asset_audio_word_${word}`, `asset_ui_screenshot_${word}`];
}

const FALLBACK_PROMPT = {
  level_1: "再听一遍，看清楚这个字。",
  level_2: "只剩两个了，看看是哪一个。",
  level_3: "看看图标，再认一认这个字。",
} as const;

export const SCENE_PRIMING_UNIT_ID = "scene_priming";

/** The scene-priming unit. It teaches no words and produces no evidence (AC-4). */
export function buildScenePrimingUnit(sceneId: string): TeachingUnit {
  const script: ScriptSegment[] = [
    { text: "听，电话响了。有人打电话找你。" },
    { text: "接下来我们看看，接电话要认哪几个字。" },
    // PRD: scene familiarity is probed during priming, not as a later stage.
    { text: "您平时自己打电话吗？说是或不是都可以。" },
  ];
  return {
    unit_id: SCENE_PRIMING_UNIT_ID,
    scene_id: sceneId,
    stage: "scene_priming",
    agent_script: script,
    visual_asset_refs: [`asset_image_scene_${sceneId}`],
    expected_response: { type: "free_speech" },
    fallback_prompt: { ...FALLBACK_PROMPT },
  };
}

export interface WordUnitLocation {
  groupIndex: number;
  wordIndex: number;
}

/** The word at a location, or undefined when the location is out of range. */
export function wordAt(location: WordUnitLocation): TargetWord | undefined {
  const group = WORD_GROUPS.find((entry) => entry.group_index === location.groupIndex);
  return group?.words[location.wordIndex];
}

/**
 * Build one word's teaching unit at a stage.
 *
 * Returns null for an unknown location or for `scene_priming` (which has its
 * own unit and belongs to no word). The caller decides what null means — the
 * tool layer treats it as "scene complete".
 */
export function buildTeachingUnit(
  sceneId: string,
  location: WordUnitLocation,
  stage: TeachingStage,
): TeachingUnit | null {
  if (stage === "scene_priming") return null;

  const group = WORD_GROUPS.find((entry) => entry.group_index === location.groupIndex);
  const target = group?.words[location.wordIndex];
  if (!group || !target) return null;

  const unitId = `${sceneId}:g${group.group_index}:w${location.wordIndex}:${stage}`;
  const word = target.word;

  if (stage === "icon_guided") {
    return {
      unit_id: unitId,
      scene_id: sceneId,
      stage,
      agent_script: [
        { text: `看这个图标，这就是「${word}」字。跟我念：${word}。`, emphasis_word: word },
      ],
      visual_asset_refs: [`asset_image_word_${word}`, `asset_audio_word_${word}`],
      expected_response: { type: "repeat_word", target: word },
      fallback_prompt: { ...FALLBACK_PROMPT },
    };
  }

  // text_priority / real_interface verify by ear-to-glyph selection (ADR 0003).
  const pool = group.distractors[word];
  if (!pool) return null;
  const candidates = buildCandidates(word, pool, {
    seed: group.group_index * 100 + location.wordIndex,
  });

  return {
    unit_id: unitId,
    scene_id: sceneId,
    stage,
    agent_script: [
      stage === "text_priority"
        ? { text: `听好，把「${word}」选出来。`, emphasis_word: word }
        : { text: `在真的手机界面上，找到「${word}」。`, emphasis_word: word },
    ],
    visual_asset_refs:
      stage === "text_priority"
        ? [`asset_audio_word_${word}`]
        : [`asset_ui_screenshot_${word}`, `asset_audio_word_${word}`],
    expected_response: {
      type: "identify_from_options",
      options: candidates.options.map((c) => c.word),
    },
    fallback_prompt: { ...FALLBACK_PROMPT },
  };
}
