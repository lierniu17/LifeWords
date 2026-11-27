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

import type { DistractorPool, Scene, TargetWord, WordGroup } from "./types.ts";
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
