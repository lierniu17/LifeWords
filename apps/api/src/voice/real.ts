// The LLM stand-in for VOICE_ADAPTER=real without DEEPSEEK_API_KEY.
// It throws rather than faking success, so nothing looks integrated when it is
// not. Speech is in aliyun-isi.ts; the configured LLM is deepseek-llm.ts.

import type { LlmAdapter, LlmTurnInput, LlmTurnOutput } from "@app/shared";

export class UnconfiguredLlmAdapter implements LlmAdapter {
  async respond(_input: LlmTurnInput): Promise<LlmTurnOutput> {
    throw new Error("未配置 DEEPSEEK_API_KEY，LLM 不可用");
  }
}
