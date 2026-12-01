// Voice adapter composition.
//
// Default is the stub set: running the product locally must not require a vendor
// account. `VOICE_ADAPTER=real` is the deliberate opt-in to Aliyun ISI for
// speech, plus DeepSeek for the LLM when DEEPSEEK_API_KEY is set.

import type { LlmAdapter, SttAdapter, TtsAdapter, TtsCache } from "@app/shared";
import { type AliyunConfig, readAliyunConfig } from "./aliyun-config.ts";
import { AliyunIsiClient, AliyunSttAdapter, AliyunTtsAdapter } from "./aliyun-isi.ts";
import { type DeepSeekConfig, readDeepSeekConfig } from "./deepseek-config.ts";
import { DeepSeekLlmAdapter } from "./deepseek-llm.ts";
import { UnconfiguredLlmAdapter } from "./real.ts";
import {
  createStubVoiceSet,
  InMemoryTtsCache,
  type ScriptedSttOptions,
  TTS_TRANSITION_LINE,
} from "./stubs.ts";

export interface VoiceAdapters {
  stt: SttAdapter;
  tts: TtsAdapter;
  llm: LlmAdapter;
  cache: TtsCache;
  /** True while the composition root is using test doubles. */
  stubbed: boolean;
}

export function createStubAdapters(options: ScriptedSttOptions = {}): VoiceAdapters {
  const set = createStubVoiceSet(options);
  return { stt: set.stt, tts: set.tts, llm: set.llm, cache: set.cache, stubbed: true };
}

export function createRealAdapters(
  config: AliyunConfig,
  deepseek: DeepSeekConfig | null = null,
): VoiceAdapters {
  const client = new AliyunIsiClient(config);
  return {
    stt: new AliyunSttAdapter(client),
    tts: new AliyunTtsAdapter(client),
    llm: deepseek ? new DeepSeekLlmAdapter(deepseek) : new UnconfiguredLlmAdapter(),
    cache: new InMemoryTtsCache([TTS_TRANSITION_LINE]),
    stubbed: false,
  };
}

/**
 * Composition from an explicit mode. The entry point passes its env once; tests
 * pass "stub" directly and never depend on process env.
 */
export function createVoiceAdapters(
  mode: "stub" | "real",
  env: Record<string, string | undefined> = {},
): VoiceAdapters {
  return mode === "real"
    ? createRealAdapters(readAliyunConfig(env), readDeepSeekConfig(env))
    : createStubAdapters();
}

export {
  FixedLlmAdapter,
  InMemoryTtsCache,
  PlaceholderTtsAdapter,
  placeholderAudio,
  ScriptedSttAdapter,
  SttUnavailableError,
  TTS_TRANSITION_LINE,
  TtsUnavailableError,
} from "./stubs.ts";
