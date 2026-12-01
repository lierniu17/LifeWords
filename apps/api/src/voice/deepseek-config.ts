// DeepSeek credentials — optional, unlike the Aliyun keys.
//
// Speech works without an LLM (no live path calls it yet), so a missing key must
// not stop VOICE_ADAPTER=real from starting. Without one, the composition root
// keeps an LLM that fails loudly by name instead of pretending to answer.

export interface DeepSeekConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

export const DEEPSEEK_DEFAULT_MODEL = "deepseek-chat";
export const DEEPSEEK_DEFAULT_BASE_URL = "https://api.deepseek.com";

export function readDeepSeekConfig(env: Record<string, string | undefined>): DeepSeekConfig | null {
  const apiKey = env.DEEPSEEK_API_KEY?.trim() ?? "";
  if (!apiKey) return null;
  return {
    apiKey,
    model: env.DEEPSEEK_MODEL?.trim() || DEEPSEEK_DEFAULT_MODEL,
    baseUrl: (env.DEEPSEEK_BASE_URL?.trim() || DEEPSEEK_DEFAULT_BASE_URL).replace(/\/+$/, ""),
  };
}
