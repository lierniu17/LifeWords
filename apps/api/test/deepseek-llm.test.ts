// DeepSeek LLM adapter — recorded HTTP shapes, no network.

import type { LlmTurnInput } from "@app/shared";
import { describe, expect, it } from "vitest";
import { readDeepSeekConfig } from "../src/voice/deepseek-config.ts";
import { DeepSeekLlmAdapter, LlmUnavailableError } from "../src/voice/deepseek-llm.ts";
import { createRealAdapters } from "../src/voice/index.ts";

const config = { apiKey: "sk-test", model: "deepseek-chat", baseUrl: "https://api.deepseek.com" };

const input: LlmTurnInput = {
  stage: "icon_guided",
  agent_script: [{ text: "这个绿色的按钮写着接听。", emphasis_word: "接听" }],
  learner_transcript: "等我一下",
  expected_response: { type: "repeat_word", target: "接听" },
  recent_turns: [{ role: "agent", text: "跟我念：接听。" }],
};

function completion(content: string): Response {
  return Response.json({
    id: "chatcmpl-1",
    object: "chat.completion",
    model: "deepseek-chat",
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
  });
}

function adapterWith(handler: (url: URL, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: URL; init: RequestInit }[] = [];
  const fetchFn = async (url: string | URL | Request, init: RequestInit = {}) => {
    const parsed = new URL(String(url));
    calls.push({ url: parsed, init });
    return handler(parsed, init);
  };
  return {
    llm: new DeepSeekLlmAdapter(config, { fetch: fetchFn as typeof fetch, timeoutMs: 50 }),
    calls,
  };
}

describe("DeepSeekLlmAdapter", () => {
  it("asks chat/completions for a JSON reply and returns the line and intent", async () => {
    const { llm, calls } = adapterWith(() =>
      completion(JSON.stringify({ text: "好，不着急，我等你。", intent: "hold_on" })),
    );

    await expect(llm.respond(input)).resolves.toEqual({
      text: "好，不着急，我等你。",
      intent: "hold_on",
    });

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url.href).toBe("https://api.deepseek.com/chat/completions");
    expect(call?.init.method).toBe("POST");
    expect(new Headers(call?.init.headers).get("authorization")).toBe("Bearer sk-test");
    const body = JSON.parse(String(call?.init.body));
    expect(body.model).toBe("deepseek-chat");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages[0].role).toBe("system");
    const user = body.messages.at(-1);
    expect(user.role).toBe("user");
    expect(user.content).toContain("这个绿色的按钮写着接听。");
    expect(user.content).toContain("等我一下");
    expect(user.content).toContain("接听");
    expect(user.content).toContain("跟我念：接听。");
  });

  it("maps an intent outside the contract to unknown", async () => {
    const { llm } = adapterWith(() =>
      completion(JSON.stringify({ text: "我们再来一次。", intent: "celebrate" })),
    );

    await expect(llm.respond(input)).resolves.toEqual({
      text: "我们再来一次。",
      intent: "unknown",
    });
  });

  it.each([
    ["non-JSON content", "好的"],
    ["an empty line", JSON.stringify({ text: "  ", intent: "repeat" })],
  ])("refuses %s rather than speaking it", async (_label, content) => {
    const { llm } = adapterWith(() => completion(content));

    await expect(llm.respond(input)).rejects.toBeInstanceOf(LlmUnavailableError);
  });

  it("surfaces an HTTP failure as LlmUnavailableError", async () => {
    const { llm } = adapterWith(() =>
      Response.json({ error: { message: "Authentication Fails" } }, { status: 401 }),
    );

    await expect(llm.respond(input)).rejects.toBeInstanceOf(LlmUnavailableError);
  });

  it("gives up after the timeout", async () => {
    const { llm } = adapterWith(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );

    await expect(llm.respond(input)).rejects.toBeInstanceOf(LlmUnavailableError);
  });
});

describe("DeepSeek configuration", () => {
  it("is optional: no key means no DeepSeek config", () => {
    expect(readDeepSeekConfig({})).toBeNull();
    expect(readDeepSeekConfig({ DEEPSEEK_API_KEY: "  " })).toBeNull();
  });

  it("defaults the model and base URL", () => {
    expect(readDeepSeekConfig({ DEEPSEEK_API_KEY: "sk-x" })).toEqual({
      apiKey: "sk-x",
      model: "deepseek-chat",
      baseUrl: "https://api.deepseek.com",
    });
  });

  it("real adapters without a key keep an LLM that fails loudly", async () => {
    const aliyun = { accessKeyId: "a", accessKeySecret: "b", appKey: "c" };

    const withoutKey = createRealAdapters(aliyun, null);
    await expect(withoutKey.llm.respond(input)).rejects.toThrow(/DEEPSEEK_API_KEY/);

    const withKey = createRealAdapters(aliyun, config);
    expect(withKey.llm).toBeInstanceOf(DeepSeekLlmAdapter);
  });
});
