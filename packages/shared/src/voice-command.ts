// Voice commands that are NOT teaching answers: the brake, the fatigue exit
// and the spoken replay. Shared so the Bridge's classifier and the browser's
// UI agree on the phrase table; the decision is a pure lookup.

import { detectStopIntent } from "./stop-intent.ts";
import { containsDelayPhrase } from "./turn-taking.ts";

export type VoiceCommand = "wait" | "fatigue" | "replay" | "none";

export const REPLAY_PHRASES = ["再听一遍", "再听", "重听"] as const;

/**
 * Order matters: a delay phrase wins over every action (the learner is asking
 * for time), then an explicit stop, then replay. Everything else is not a
 * command and must be ignored by the command listener.
 */
export function classifyVoiceCommand(transcript: string): VoiceCommand {
  const normalized = transcript.trim();
  if (normalized.length === 0) return "none";
  if (containsDelayPhrase(normalized)) return "wait";
  if (detectStopIntent(normalized)) return "fatigue";
  if (REPLAY_PHRASES.some((phrase) => normalized.includes(phrase))) return "replay";
  return "none";
}
