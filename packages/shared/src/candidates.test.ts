import { describe, expect, it } from "vitest";
import {
  AUDIO_TO_GLYPH_CANDIDATES,
  buildCandidates,
  CandidatePoolError,
  FALLBACK_CANDIDATES,
  reduceCandidates,
} from "./candidates.ts";
import type { DistractorPool } from "./types.ts";

const POOL: DistractorPool = {
  similar_form: ["按", "拉", "挂"],
  homophone: ["街", "揭", "阶"],
};

describe("buildCandidates — 4 glyphs, target included, distractors from the pools (AC-10)", () => {
  it("builds exactly four unique candidates by default", () => {
    const set = buildCandidates("接", POOL);

    expect(AUDIO_TO_GLYPH_CANDIDATES).toBe(4);
    expect(set.options).toHaveLength(4);
    expect(new Set(set.options.map((candidate) => candidate.word)).size).toBe(4);
    expect(FALLBACK_CANDIDATES).toBe(2);
  });

  it("places the target once and reports its index", () => {
    const set = buildCandidates("接", POOL);

    expect(set.target).toBe("接");
    expect(set.options[set.targetIndex]).toEqual({ word: "接", role: "target" });
    expect(set.options.filter((candidate) => candidate.role === "target")).toHaveLength(1);
  });

  it("labels every distractor with its source pool", () => {
    const set = buildCandidates("接", POOL);
    const distractors = set.options.filter((candidate) => candidate.role !== "target");

    expect(distractors).toHaveLength(3);
    for (const candidate of distractors) {
      expect(["similar_form", "homophone"]).toContain(candidate.role);
      const pool = candidate.role === "similar_form" ? POOL.similar_form : POOL.homophone;
      expect(pool).toContain(candidate.word);
    }
  });

  it("mixes both distractor kinds when the pools allow it", () => {
    const roles = buildCandidates("接", POOL).options.map((candidate) => candidate.role);

    expect(roles).toContain("similar_form");
    expect(roles).toContain("homophone");
  });

  it("works when only one pool has entries (who has no common homophone)", () => {
    const set = buildCandidates("谁", {
      similar_form: ["准", "维", "淮"],
      homophone: [],
    });

    expect(set.options).toHaveLength(4);
    expect(set.options.filter((candidate) => candidate.role === "similar_form")).toHaveLength(3);
  });

  it("builds a 2-option set when asked (rung 2)", () => {
    const set = buildCandidates("接", POOL, { count: 2 });

    expect(set.options).toHaveLength(2);
    expect(set.options.filter((candidate) => candidate.role === "target")).toHaveLength(1);
    expect(set.options[set.targetIndex]?.word).toBe("接");
  });

  it("is deterministic for the same seed", () => {
    expect(buildCandidates("接", POOL, { seed: 7 })).toEqual(
      buildCandidates("接", POOL, { seed: 7 }),
    );
  });

  it("filters the target and duplicate distractors out of the pools", () => {
    const set = buildCandidates(
      "接",
      {
        similar_form: ["接", "按", "按"],
        homophone: ["街", "街", "揭"],
      },
      { count: 4 },
    );

    // The target appears once, as the target role, not as a distractor.
    const targetEntries = set.options.filter((candidate) => candidate.word === "接");
    expect(targetEntries).toEqual([{ word: "接", role: "target" }]);
    // Duplicates in the pools collapse; four unique glyphs remain.
    expect(new Set(set.options.map((candidate) => candidate.word)).size).toBe(4);
    expect(set.options.filter((candidate) => candidate.word === "按")).toHaveLength(1);
    expect(set.options.filter((candidate) => candidate.word === "街")).toHaveLength(1);
  });
});

describe("buildCandidates — undersized pools fail loudly", () => {
  it("throws when there are not enough distractors for 4 options", () => {
    expect(() => buildCandidates("接", { similar_form: ["按"], homophone: [] })).toThrow(
      CandidatePoolError,
    );
  });

  it("throws when there are not enough distractors for 2 options", () => {
    expect(() => buildCandidates("接", { similar_form: [], homophone: [] }, { count: 2 })).toThrow(
      CandidatePoolError,
    );
  });

  it("refuses counts other than 2 or 4", () => {
    expect(() => buildCandidates("接", POOL, { count: 3 as unknown as 2 })).toThrow(
      CandidatePoolError,
    );
  });
});

describe("reduceCandidates — rung 2 keeps the target and one distractor (AC-15)", () => {
  const full = buildCandidates("接", POOL, { seed: 0 });

  it("cuts 4 options to 2", () => {
    const reduced = reduceCandidates(full);

    expect(reduced.options).toHaveLength(2);
    expect(reduced.options[reduced.targetIndex]?.word).toBe("接");
    expect(reduced.options.filter((candidate) => candidate.role === "target")).toHaveLength(1);
  });

  it("keeps the original relative order and recomputes the target index", () => {
    const reduced = reduceCandidates(full);
    const keptWords = reduced.options.map((candidate) => candidate.word);

    expect(
      full.options.map((candidate) => candidate.word).filter((word) => keptWords.includes(word)),
    ).toEqual(keptWords);
    expect(reduced.targetIndex).toBe(keptWords.indexOf("接"));
  });

  it("is a no-op when the set is already small enough", () => {
    const small = buildCandidates("接", POOL, { count: 2 });
    expect(reduceCandidates(small)).toBe(small);
  });

  it("supports reducing explicitly to 4 (no-op for a 4-set)", () => {
    expect(reduceCandidates(full, 4)).toBe(full);
  });
});
