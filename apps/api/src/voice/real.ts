// The LLM adapter is still an EMPTY shell: no provider is chosen (PRD 14).
// It throws rather than faking success, so nothing looks integrated when it is
// not. No live path calls it yet. Speech is in aliyun-isi.ts.

import type { LlmAdapter, LlmTurnInput, LlmTurnOutput } from "@app/shared";

export class RealLlmAdapter implements LlmAdapter {
  async respond(_input: LlmTurnInput): Promise<LlmTurnOutput> {
    throw new Error("TODO: LLM 提供商未定，真实适配器尚未实现");
  }
}
