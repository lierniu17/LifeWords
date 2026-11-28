// Exact spoken-answer comparison for the (currently inactive) voice
// verification branch.
//
// Substring matching is not a capability test in Chinese: "接电话" contains
// "接", but saying the word "打电话" is not the same as identifying the glyph
// "接". The only safe comparison is the whole normalized utterance.
//
// Normalization is deliberately narrow: NFKC (full-width/half-width), remove
// all whitespace and punctuation, remove the three modal particles the learner
// may prefix/suffix, then require an exact match. It never uses fuzzy or
// homophone matching.

const PUNCTUATION_OR_SPACE = /[\p{P}\s]/gu;
const MODAL_PARTICLES = /[嗯啊哦]/gu;

/** Normalize one spoken answer for exact comparison with a target glyph. */
export function normalizeSpokenAnswer(text: string): string {
  return text
    .normalize("NFKC")
    .replace(PUNCTUATION_OR_SPACE, "")
    .replace(MODAL_PARTICLES, "")
    .trim();
}

/** True only when the whole normalized answer equals the whole target. */
export function isExactSpokenAnswer(transcript: string, target: string): boolean {
  const normalized = normalizeSpokenAnswer(transcript);
  return normalized.length > 0 && normalized === normalizeSpokenAnswer(target);
}
