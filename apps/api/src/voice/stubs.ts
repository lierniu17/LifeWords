// Voice stubs — deterministic, scripted, and failure-injectable.
//
// These are what unit/service tests and BOT-3 run against while no provider is
// chosen. They are intentionally dumb: fixed audio in, fixed transcript out.
// Failure modes ("once" / "always") exist so AC-25's degradation paths are
// testable without a network.

import type {
  AudioChunk,
  LlmAdapter,
  LlmTurnInput,
  LlmTurnOutput,
  SttAdapter,
  SttAudioInput,
  SttResult,
  TtsAdapter,
  TtsCache,
  TtsRequest,
  TtsResult,
  VoiceTransport,
  WordConfidence,
} from "@app/shared";

export type FailureMode = "none" | "once" | "always";

export class SttUnavailableError extends Error {
  constructor(message = "STT unavailable (stub)") {
    super(message);
    this.name = "SttUnavailableError";
  }
}

export class TtsUnavailableError extends Error {
  constructor(message = "TTS unavailable (stub)") {
    super(message);
    this.name = "TtsUnavailableError";
  }
}

export interface ScriptedSttOptions {
  transcript?: string;
  confidence?: number;
  wordConfidences?: WordConfidence[];
  language?: string;
  failure?: FailureMode;
}

/** Feeds back a fixed transcript/confidence for whatever audio it receives. */
export class ScriptedSttAdapter implements SttAdapter {
  readonly transport: VoiceTransport = "backend_proxy";
  private failure: FailureMode;
  private calls = 0;

  constructor(private options: ScriptedSttOptions = {}) {
    this.failure = options.failure ?? "none";
  }

  /** BOT-3 / tests: change the injected failure at runtime. */
  configureFailure(mode: FailureMode): void {
    this.failure = mode;
    this.calls = 0;
  }

  setResult(result: Omit<ScriptedSttOptions, "failure">): void {
    this.options = { ...this.options, ...result };
  }

  get callCount(): number {
    return this.calls;
  }

  async transcribe(_input: SttAudioInput): Promise<SttResult> {
    this.calls += 1;
    const shouldFail = this.failure === "always" || (this.failure === "once" && this.calls === 1);
    if (shouldFail) throw new SttUnavailableError();

    return {
      transcript: this.options.transcript ?? "接",
      confidence: this.options.confidence ?? 0.95,
      wordConfidences: this.options.wordConfidences,
      isFinal: true,
      language: this.options.language ?? "zh-CN",
    };
  }
}

/** Fixed placeholder audio; the bytes are deliberately meaningless. */
export function placeholderAudio(seed = "stub"): AudioChunk {
  return { data: new TextEncoder().encode(seed), encoding: "pcm16" };
}

export interface PlaceholderTtsOptions {
  failure?: FailureMode;
}

export class PlaceholderTtsAdapter implements TtsAdapter {
  readonly transport: VoiceTransport = "backend_proxy";
  private failure: FailureMode;
  private calls = 0;
  lastRequest: TtsRequest | null = null;

  constructor(options: PlaceholderTtsOptions = {}) {
    this.failure = options.failure ?? "none";
  }

  configureFailure(mode: FailureMode): void {
    this.failure = mode;
    this.calls = 0;
  }

  get callCount(): number {
    return this.calls;
  }

  async synthesize(request: TtsRequest): Promise<TtsResult> {
    this.calls += 1;
    this.lastRequest = request;
    const shouldFail = this.failure === "always" || (this.failure === "once" && this.calls === 1);
    if (shouldFail) throw new TtsUnavailableError();

    return {
      audio: placeholderAudio(request.text),
      format: "pcm16",
      durationMs: Math.max(300, request.text.length * 180),
      cached: false,
    };
  }
}

/**
 * In-memory pre-synthesis cache. `preload` is how content-build would populate
 * it; `get` is keyed on the exact script text so a reworded line misses rather
 * than playing the wrong words.
 */
export class InMemoryTtsCache implements TtsCache {
  private readonly entries = new Map<string, TtsResult>();

  constructor(seed: readonly string[] = []) {
    for (const text of seed) this.preload(text);
  }

  preload(text: string): void {
    this.entries.set(text, {
      audio: placeholderAudio(`cached:${text}`),
      format: "pcm16",
      durationMs: Math.max(300, text.length * 180),
      cached: true,
    });
  }

  async get(agentScriptText: string): Promise<TtsResult | null> {
    return this.entries.get(agentScriptText) ?? null;
  }

  async put(agentScriptText: string, result: TtsResult): Promise<void> {
    this.entries.set(agentScriptText, { ...result, cached: true });
  }
}

/** The transition line the session speaks when TTS itself is down. */
export const TTS_TRANSITION_LINE = "我们继续，慢慢来。";

export class FixedLlmAdapter implements LlmAdapter {
  constructor(private text = "我们继续，慢慢来。") {}

  setReply(text: string): void {
    this.text = text;
  }

  async respond(_input: LlmTurnInput): Promise<LlmTurnOutput> {
    return { text: this.text, intent: "unknown" };
  }
}

export interface StubVoiceSet {
  stt: ScriptedSttAdapter;
  tts: PlaceholderTtsAdapter;
  llm: FixedLlmAdapter;
  cache: InMemoryTtsCache;
}

/** The default local/E2E voice stack: scripted, cached, no network. */
export function createStubVoiceSet(options: ScriptedSttOptions = {}): StubVoiceSet {
  return {
    // Forward the whole option set: failure injection (`once`/`always`) is how
    // AC-25's degradation paths are exercised from the route and E2E layers.
    stt: new ScriptedSttAdapter(options),
    tts: new PlaceholderTtsAdapter(),
    llm: new FixedLlmAdapter(),
    cache: new InMemoryTtsCache([TTS_TRANSITION_LINE]),
  };
}
