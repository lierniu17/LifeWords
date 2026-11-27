// Voice adapters — real implementations, intentionally EMPTY shells.
//
// The provider is not chosen (spec "待定项"). These classes exist so the
// composition root has a place to wire a provider later, and so nobody has to
// change the interfaces when that happens. They throw rather than fake success:
// silently returning a canned transcript from a "real" adapter would make the
// system look integrated when it is not.
//
// TODO(provider): implement once the STT/TTS/LLM vendors are decided.
//   * keep API keys on the Bridge; only short-lived session tokens may reach
//     the browser (PRD 4.3 / 4.5);
//   * preserve word-level confidence when the provider offers it;
//   * never write raw audio anywhere (AC-29).

import type {
  LlmAdapter,
  LlmTurnInput,
  LlmTurnOutput,
  SttAdapter,
  SttAudioInput,
  SttResult,
  TtsAdapter,
  TtsRequest,
  TtsResult,
  VoiceSessionToken,
  VoiceTransport,
} from "@app/shared";

const NOT_CONFIGURED = "TODO: 语音服务商未定，真实适配器尚未实现";

export class RealSttAdapter implements SttAdapter {
  readonly transport: VoiceTransport = "backend_proxy";

  async transcribe(_input: SttAudioInput): Promise<SttResult> {
    throw new Error(NOT_CONFIGURED);
  }

  async issueSessionToken(_learnerId: string, _sessionId: string): Promise<VoiceSessionToken> {
    throw new Error(NOT_CONFIGURED);
  }
}

export class RealTtsAdapter implements TtsAdapter {
  readonly transport: VoiceTransport = "backend_proxy";

  async synthesize(_request: TtsRequest): Promise<TtsResult> {
    throw new Error(NOT_CONFIGURED);
  }
}

export class RealLlmAdapter implements LlmAdapter {
  async respond(_input: LlmTurnInput): Promise<LlmTurnOutput> {
    throw new Error(NOT_CONFIGURED);
  }
}
