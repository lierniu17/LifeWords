// Audio-to-glyph candidate generation (AC-10, ADR 0003).
//
// The machine says the word; the learner picks the glyph. Distractors come
// from two curated pools — similar form and homophone — never from generated
// text, because "close enough to confuse" is a content decision (spec risk
// three).
//
// Deterministic by construction: the same word, pool and seed always produce
// the same candidate order. A seeded shuffle keeps the target from always
// sitting in slot one without making the tests random.

import type { DistractorPool } from "./types.ts";

export type CandidateRole = "target" | "similar_form" | "homophone";

export interface Candidate {
  word: string;
  role: CandidateRole;
}

export interface CandidateSet {
  target: string;
  options: Candidate[];
  /** Index of the target inside `options`, for the rung-2 highlight. */
  targetIndex: number;
}

export const AUDIO_TO_GLYPH_CANDIDATES = 4;
export const FALLBACK_CANDIDATES = 2;

export class CandidatePoolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CandidatePoolError";
  }
}

function uniqueWords(words: readonly string[]): string[] {
  return [...new Set(words)];
}

/** Small deterministic PRNG (mulberry32) — no dependency, stable across runs. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], seed: number): T[] {
  const result = [...items];
  const random = mulberry32(seed);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = result[i];
    const b = result[j];
    if (a !== undefined && b !== undefined) {
      result[i] = b;
      result[j] = a;
    }
  }
  return result;
}

export interface BuildCandidatesOptions {
  /** 4 normally; 2 for fallback rung 2. Defaults to 4. */
  count?: 2 | 4;
  /** Same seed → same order. Defaults to 0. */
  seed?: number;
}

/**
 * Build a candidate set for one target word.
 *
 * Distractors alternate between the two pools so a 4-option set contains both
 * kinds when the content provides them; duplicates and the target itself are
 * filtered out. Throws rather than silently returning a 3-option set: an
 * undersized pool is a content bug that should fail loudly in tests/build.
 */
export function buildCandidates(
  target: string,
  pool: DistractorPool,
  options: BuildCandidatesOptions = {},
): CandidateSet {
  const count = options.count ?? AUDIO_TO_GLYPH_CANDIDATES;
  const seed = options.seed ?? 0;

  if (count !== 2 && count !== 4) {
    throw new CandidatePoolError(`candidate count must be 2 or 4, got ${count}`);
  }

  const similar = uniqueWords(pool.similar_form).filter((word) => word !== target);
  const homophone = uniqueWords(pool.homophone).filter(
    (word) => word !== target && !similar.includes(word),
  );

  const distractors: Candidate[] = [];
  let similarIndex = 0;
  let homophoneIndex = 0;
  while (
    distractors.length < count - 1 &&
    (similarIndex < similar.length || homophoneIndex < homophone.length)
  ) {
    const similarWord = similar[similarIndex];
    if (similarWord !== undefined) {
      distractors.push({ word: similarWord, role: "similar_form" });
      similarIndex++;
    }
    if (distractors.length < count - 1) {
      const homophoneWord = homophone[homophoneIndex];
      if (homophoneWord !== undefined) {
        distractors.push({ word: homophoneWord, role: "homophone" });
        homophoneIndex++;
      }
    }
  }

  if (distractors.length !== count - 1) {
    throw new CandidatePoolError(
      `need ${count - 1} distractors for "${target}", got ${distractors.length}`,
    );
  }

  const ordered = shuffled([{ word: target, role: "target" as const }, ...distractors], seed);
  const targetIndex = ordered.findIndex((candidate) => candidate.word === target);

  return { target, options: ordered, targetIndex };
}

/**
 * Rung 2: keep the target and enough distractors to reach `count`, preserving
 * the relative order of the original set. The target index is recomputed so
 * the UI can highlight it.
 */
export function reduceCandidates(
  set: CandidateSet,
  count: 2 | 4 = FALLBACK_CANDIDATES,
): CandidateSet {
  if (set.options.length <= count) return set;

  const targetCandidate = set.options[set.targetIndex];
  if (!targetCandidate)
    throw new CandidatePoolError(`target index out of range: ${set.targetIndex}`);

  const kept: Candidate[] = [targetCandidate];
  for (const candidate of set.options) {
    if (kept.length >= count) break;
    if (candidate.word !== targetCandidate.word) kept.push(candidate);
  }

  const options = set.options.filter((candidate) => kept.includes(candidate));
  return {
    target: set.target,
    options,
    targetIndex: options.findIndex((candidate) => candidate.word === set.target),
  };
}
