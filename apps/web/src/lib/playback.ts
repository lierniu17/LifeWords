// Scripted-line playback timing.
//
// No TTS provider is selected, and the scene-priming rule (AC-3) is about
// *order*, not about which speaker produces the sound: the teaching screen must
// not appear before the priming line has finished. Having the duration in a pure
// function lets the order be tested without audio hardware, and gives the UI a
// deterministic fallback when speechSynthesis is unavailable (headless browsers,
// some Android WebViews).
//
// The numbers are deliberately conservative: a Chinese sentence is read at
// roughly 4–5 characters per second, and the floor/ceiling keep a very short or
// very long line from either flashing past or stalling the session.

export const SPEECH_MS_PER_CHAR = 180;
export const SPEECH_MIN_MS = 1_200;
export const SPEECH_MAX_MS = 6_000;

export function estimateSpeechMs(text: string): number {
  const characters = Array.from(text.trim()).length;
  if (characters === 0) return SPEECH_MIN_MS;
  return Math.min(SPEECH_MAX_MS, Math.max(SPEECH_MIN_MS, characters * SPEECH_MS_PER_CHAR));
}
