// DeepSeek LLM adapter — one improvised line plus an intent label per call.
//
// OpenAI-compatible chat/completions in JSON mode. The model only phrases the
// line and labels what the learner said; it never decides the stage or whether
// a word was learnt (PRD: transitions are encoded, not left to the LLM). So the
// reply is validated hard: an intent outside the contract becomes "unknown",
// and anything unparseable or empty throws rather than reaching the speaker.
//
// The key stays in this process; it never reaches the browser or a log line.

import type { LlmAdapter, LlmIntent, LlmTurnInput, LlmTurnOutput } from "@app/shared";
import type { DeepSeekConfig } from "./deepseek-config.ts";

export class LlmUnavailableError extends Error {
  constructor(message = "LLM 暂时不可用") {
    super(message);
    this.name = "LlmUnavailableError";
  }
}

export interface DeepSeekOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** A live turn waits on this; beyond it the session uses its scripted fallback. */
const REQUEST_TIMEOUT_MS = 8_000;
/** One or two short sentences; the cap also bounds cost per call. */
const MAX_TOKENS = 200;

const INTENTS: readonly LlmIntent[] = ["repeat", "identify", "refuse", "hold_on", "unknown"];

const STAGE_LABEL: Record<LlmTurnInput["stage"], string> = {
  scene_priming: "场景导入",
  icon_guided: "图标引导",
  text_priority: "文字优先",
  real_interface: "真实界面",
};

const SYSTEM_PROMPT = [
  "你是 LifeWords 的语音陪练，陪识字不多的长辈认手机「接电话」界面上的字。",
  "你只负责两件事：",
  "1. 说一句接下来要讲的话：口语、亲切、简短，一到两句，不超过 40 个字，不用表情和符号。",
  "2. 判断长辈刚才那句话的意图，只能是以下之一：",
  "   repeat（在跟读）、identify（在指认/说出是哪个字）、refuse（不想学/拒绝）、",
  "   hold_on（让你等一下）、unknown（都不是或听不清）。",
  "你不评判对错，不宣布学会没学会，不跳到别的话题，教学内容以给你的脚本为准。",
  '只输出 JSON：{"text": "要说的话", "intent": "上面五个值之一"}',
].join("\n");

function describeExpected(expected: LlmTurnInput["expected_response"]): string {
  switch (expected.type) {
    case "repeat_word":
      return `跟读「${expected.target}」`;
    case "identify_from_options":
      return `从这些字里指认：${expected.options.join("、")}`;
    case "free_speech":
      return "自由说话";
    case "confirm":
      return `回答确认问题：${expected.question}`;
  }
}

function userMessage(input: LlmTurnInput): string {
  const lines = [
    `当前阶段：${STAGE_LABEL[input.stage]}`,
    `教学脚本：${input.agent_script.map((segment) => segment.text).join("")}`,
    `这一轮期望长辈：${describeExpected(input.expected_response)}`,
  ];
  if (input.recent_turns?.length) {
    lines.push("最近的对话：");
    for (const turn of input.recent_turns) {
      lines.push(`${turn.role === "agent" ? "你" : "长辈"}：${turn.text}`);
    }
  }
  lines.push(`长辈刚才说：${input.learner_transcript?.trim() || "（没有说话）"}`);
  return lines.join("\n");
}

function parseReply(content: unknown): LlmTurnOutput {
  if (typeof content !== "string") throw new LlmUnavailableError("LLM 没有返回内容");
  let parsed: { text?: unknown; intent?: unknown };
  try {
    parsed = JSON.parse(content) as typeof parsed;
  } catch {
    throw new LlmUnavailableError("LLM 返回的不是 JSON");
  }
  const text = typeof parsed.text === "string" ? parsed.text.trim() : "";
  if (!text) throw new LlmUnavailableError("LLM 返回了空台词");
  const intent = INTENTS.find((value) => value === parsed.intent) ?? "unknown";
  return { text, intent };
}

export class DeepSeekLlmAdapter implements LlmAdapter {
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(
    private readonly config: DeepSeekConfig,
    options: DeepSeekOptions = {},
  ) {
    this.fetchFn = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  }

  async respond(input: LlmTurnInput): Promise<LlmTurnOutput> {
    let response: Response;
    try {
      response = await this.fetchFn(`${this.config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.config.apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: this.config.model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userMessage(input) },
          ],
          response_format: { type: "json_object" },
          max_tokens: MAX_TOKENS,
          temperature: 0.7,
          stream: false,
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new LlmUnavailableError("LLM 请求失败或超时");
    }

    if (!response.ok) throw new LlmUnavailableError(`LLM 返回 HTTP ${response.status}`);

    let body: { choices?: { message?: { content?: unknown } }[] };
    try {
      body = (await response.json()) as typeof body;
    } catch {
      throw new LlmUnavailableError("LLM 响应无法解析");
    }
    return parseReply(body.choices?.[0]?.message?.content);
  }
}
