// "I'm tired / I'm stopping" detection (AC-22).
//
// This is NOT a teaching judgement, so it does not live in @app/shared's
// pedagogy modules: it is a small intent lookup over the learner's transcript.
// The consequence is handled by the session engine, which enters the summary
// immediately and asks no follow-up question.

export const STOP_PHRASES = [
  "不学了",
  "不学",
  "不想学",
  "累了",
  "困了",
  "歇会儿",
  "休息",
  "先到这",
  "先到这儿",
] as const;

/** Whether the transcript asks to stop. Matching is intentionally generous. */
export function detectStopIntent(transcript: string): boolean {
  const normalized = transcript.trim();
  if (normalized.length === 0) return false;
  return STOP_PHRASES.some((phrase) => normalized.includes(phrase));
}
