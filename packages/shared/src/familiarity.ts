// Scene-familiarity probe (PRD: "scene_priming 用一句话探测熟悉度").
//
// The Agent asks whether the learner usually makes phone calls. This module is
// the only judgement: a small phrase table, no model call, no evidence. Every
// ambiguous, empty or unrelated answer defaults to "unfamiliar" so the lesson
// never waits on a response that may not come.

export type Familiarity = "familiar" | "unfamiliar";

/** Checked first: "不会" contains the familiar "会". */
export const UNFAMILIAR_PHRASES = ["不", "没有", "不会", "不清楚", "没打过"] as const;

export const FAMILIAR_PHRASES = ["熟", "会", "经常", "常打"] as const;

/** Classify one transcript. Silence, noise and off-topic answers are unfamiliar. */
export function classifyFamiliarity(transcript: string): Familiarity {
  const normalized = transcript.trim();
  if (normalized.length === 0) return "unfamiliar";
  if (UNFAMILIAR_PHRASES.some((phrase) => normalized.includes(phrase))) return "unfamiliar";
  if (FAMILIAR_PHRASES.some((phrase) => normalized.includes(phrase))) return "familiar";
  return "unfamiliar";
}
