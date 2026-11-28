// Dev/E2E-only voice script.
//
// This module is imported dynamically behind `import.meta.env.DEV` AND a URL
// parameter, so a production build can never reach it. It exists because the
// Bridge's spoken-turn endpoint is not mounted yet (see the batch-4 report):
// BOT cases still need to drive the real microphone button through a fixed
// transcript, and the spec allows a URL-parameter injection for exactly that.
//
// `?voiceStub=1` returns the fallback transcript (the current target word, or
// "打电话" for scene selection); `?voiceStub=累了` returns that literal, which
// is how AC-22's spoken stop is exercised without speech recognition.

export interface DevVoiceScript {
  transcript: string;
  confidence: number;
}

export function hasDevVoiceStub(search: string): boolean {
  return new URLSearchParams(search).has("voiceStub");
}

export function readDevVoiceScript(search: string, fallbackTranscript: string): DevVoiceScript {
  const params = new URLSearchParams(search);
  const raw = params.get("voiceStub");
  const confidence = Number(params.get("voiceConfidence") ?? "0.95");

  if (raw === null || raw === "" || raw === "1" || raw === "default") {
    return { transcript: fallbackTranscript, confidence };
  }

  return {
    transcript: raw,
    confidence: Number.isFinite(confidence) ? confidence : 0.95,
  };
}
