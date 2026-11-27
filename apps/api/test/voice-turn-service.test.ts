// Service seam — voice degradation paths (AC-25).
//
// The stubs can be configured to fail once or forever, which is exactly what
// BOT-3 needs at the UI level. Here we assert the service consequences:
// silent retry, fallback rung 2, cached transition audio, and pause with
// progress preserved.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DbHandle } from "../src/db/client.ts";
import { truncateAll } from "../src/repositories/test-support-repository.ts";
import { handleSpokenTurn, type VoiceTurnDeps } from "../src/services/voice-turn-service.ts";
import {
  InMemoryTtsCache,
  PlaceholderTtsAdapter,
  placeholderAudio,
  ScriptedSttAdapter,
  TTS_TRANSITION_LINE,
} from "../src/voice/index.ts";
import { connectTestDb } from "./test-database.ts";

let handle: DbHandle;

beforeAll(() => {
  handle = connectTestDb();
});

afterAll(async () => {
  await handle.close();
});

beforeEach(async () => {
  await truncateAll(handle.db);
});

function deps(overrides: Partial<VoiceTurnDeps> = {}): VoiceTurnDeps {
  return {
    db: handle.db,
    stt: new ScriptedSttAdapter({ transcript: "接", confidence: 0.93 }),
    tts: new PlaceholderTtsAdapter(),
    cache: new InMemoryTtsCache([TTS_TRANSITION_LINE]),
    ...overrides,
  };
}

const input = {
  sessionId: "session-voice",
  learnerId: "learner-voice",
  audio: placeholderAudio("learner-audio"),
  agentScriptText: "很好，再听一遍。",
};

describe("STT degradation", () => {
  it("retries silently once and returns the transcript", async () => {
    const stt = new ScriptedSttAdapter({ transcript: "接", confidence: 0.93, failure: "once" });
    const result = await handleSpokenTurn(deps({ stt }), input);

    expect(result.kind).toBe("heard");
    if (result.kind !== "heard") return;
    expect(result.transcript).toBe("接");
    expect(result.stt_attempts).toBe(2);
    expect(result.band).toBe("high");
    expect(stt.callCount).toBe(2);
  });

  it("drops to fallback rung 2 after a second failure", async () => {
    const stt = new ScriptedSttAdapter({ failure: "always" });
    const result = await handleSpokenTurn(deps({ stt }), input);

    expect(result).toMatchObject({
      kind: "fallback",
      level: 2,
      reason: "stt_unavailable",
      stt_attempts: 2,
    });
    expect(stt.callCount).toBe(2);
  });

  it("passes word-level confidence through when the provider supplies it", async () => {
    const stt = new ScriptedSttAdapter({
      transcript: "接电话",
      confidence: 0.7,
      wordConfidences: [{ word: "接", confidence: 0.8 }],
    });
    const result = await handleSpokenTurn(deps({ stt }), input);

    expect(result.kind).toBe("heard");
    if (result.kind !== "heard") return;
    expect(result.band).toBe("medium");
    expect(result.wordConfidences).toEqual([{ word: "接", confidence: 0.8 }]);
  });
});

describe("TTS degradation", () => {
  it("plays pre-synthesised transition audio when live TTS fails", async () => {
    const tts = new PlaceholderTtsAdapter({ failure: "always" });
    const result = await handleSpokenTurn(deps({ tts }), input);

    expect(result.kind).toBe("heard");
    if (result.kind !== "heard") return;
    expect(result.tts_source).toBe("cache");
    expect(result.audio.cached).toBe(true);
    expect(result.spoken_text).toBe(TTS_TRANSITION_LINE);
  });

  it("uses the requested line's cache entry before the transition line", async () => {
    const cache = new InMemoryTtsCache([input.agentScriptText, TTS_TRANSITION_LINE]);
    const tts = new PlaceholderTtsAdapter({ failure: "always" });
    const result = await handleSpokenTurn(deps({ tts, cache }), input);

    expect(result.kind).toBe("heard");
    if (result.kind !== "heard") return;
    expect(result.spoken_text).toBe(input.agentScriptText);
  });

  it("pauses with progress preserved when TTS fails and nothing is cached", async () => {
    const tts = new PlaceholderTtsAdapter({ failure: "always" });
    const result = await handleSpokenTurn(deps({ tts, cache: new InMemoryTtsCache([]) }), input);

    expect(result).toEqual({
      kind: "paused",
      reason: "tts_unavailable",
      preserved_progress: true,
    });
  });
});

describe("both unavailable", () => {
  it("pauses without losing progress instead of surfacing an error", async () => {
    const stt = new ScriptedSttAdapter({ failure: "always" });
    const tts = new PlaceholderTtsAdapter({ failure: "always" });
    const result = await handleSpokenTurn(
      deps({ stt, tts, cache: new InMemoryTtsCache([]) }),
      input,
    );

    expect(result).toEqual({
      kind: "paused",
      reason: "stt_and_tts_unavailable",
      preserved_progress: true,
    });
  });
});
