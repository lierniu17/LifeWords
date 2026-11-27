import { describe, expect, it } from "vitest";
import { buildCandidates } from "./candidates.ts";
import {
  distractorPoolFor,
  groupForWord,
  PHONE_CALL_SCENE_ID,
  SCENE_DEFINITION,
  TARGET_WORDS,
  WORD_GROUPS,
} from "./content.ts";
import type { DistractorPool } from "./types.ts";
import { LIT_LATENCY_MS, VERIFICATION_RULES } from "./verification.ts";

function poolFor(target: string): DistractorPool {
  const pool = distractorPoolFor(target);
  if (!pool) throw new Error(`no distractor pool for ${target}`);
  return pool;
}

describe("word groups — four groups, fixed contents and order (AC-6)", () => {
  it("has exactly four groups numbered 1..4 in order", () => {
    expect(WORD_GROUPS).toHaveLength(4);
    expect(WORD_GROUPS.map((group) => group.group_index)).toEqual([1, 2, 3, 4]);
  });

  it.each([
    [0, ["谁", "妈", "家"]],
    [1, ["接", "喂", "听", "说"]],
    [2, ["打", "电", "话", "通"]],
    [3, ["挂", "断", "时", "回"]],
  ])("group %i is exactly %j", (index, expected) => {
    expect(WORD_GROUPS[index].words.map((word) => word.word)).toEqual(expected);
  });

  it("contains 15 target words in teaching order", () => {
    expect(TARGET_WORDS.map((word) => word.word)).toEqual([
      "谁",
      "妈",
      "家",
      "接",
      "喂",
      "听",
      "说",
      "打",
      "电",
      "话",
      "通",
      "挂",
      "断",
      "时",
      "回",
    ]);
    expect(TARGET_WORDS).toHaveLength(15);
  });

  it("gives every target a frequency rank and component tags", () => {
    for (const word of TARGET_WORDS) {
      expect(word.frequency_rank).toBeGreaterThan(0);
      expect(word.component_tags.length).toBeGreaterThan(0);
    }
  });

  it("keeps word lookups consistent", () => {
    expect(groupForWord("谁")?.group_index).toBe(1);
    expect(groupForWord("回")?.group_index).toBe(4);
    expect(groupForWord("不存在")).toBeUndefined();
    expect(distractorPoolFor("不存在")).toBeUndefined();
  });
});

describe("scene definition", () => {
  it("is the incoming phone call with the 15 words in order", () => {
    expect(SCENE_DEFINITION.scene_id).toBe(PHONE_CALL_SCENE_ID);
    expect(SCENE_DEFINITION.life_context).toBe("phone_call");
    expect(SCENE_DEFINITION.target_words.map((word) => word.word)).toEqual(
      TARGET_WORDS.map((word) => word.word),
    );
  });

  it("uses the same mastery numbers as the judgement functions", () => {
    expect(SCENE_DEFINITION.mastery_criteria).toEqual({
      consecutiveCorrect: VERIFICATION_RULES.consecutiveCorrect,
      lastAttemptWithoutFallback: VERIFICATION_RULES.lastAttemptWithoutFallback,
      litLatencyMs: LIT_LATENCY_MS,
    });
  });

  it("declares no prerequisite scenes in phase 1", () => {
    expect(SCENE_DEFINITION.prerequisite_scenes).toEqual([]);
  });
});

describe("distractor pools are usable for every target (AC-10)", () => {
  it.each(TARGET_WORDS.map((word) => word.word))(
    "%s can fill a 4-option candidate set",
    (target) => {
      const set = buildCandidates(target, poolFor(target));
      expect(set.options).toHaveLength(4);
      expect(set.options[set.targetIndex]?.word).toBe(target);
      expect(set.options.filter((candidate) => candidate.role !== "target").length).toBe(3);
    },
  );

  it("can also fill a 2-option set for rung 2", () => {
    for (const word of TARGET_WORDS) {
      const pool = poolFor(word.word);
      expect(buildCandidates(word.word, pool, { count: 2 }).options).toHaveLength(2);
    }
  });

  it("has at least one distractor of a real source kind per word", () => {
    for (const word of TARGET_WORDS) {
      const pool = poolFor(word.word);
      expect(pool.similar_form.length + pool.homophone.length).toBeGreaterThanOrEqual(3);
    }
  });
});
