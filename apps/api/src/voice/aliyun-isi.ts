// Aliyun ISI adapters — recognition and synthesis through the Bridge.
//
// One-shot REST recognition, not the streaming socket: the browser already
// posts one finished clip per turn, and REST answered in 185–314 ms when probed
// (2026-11-30). It reports no confidence, which nothing judges by (AC-17).
//
// Audio is held only for the duration of a call and never written (AC-29). Keys
// and tokens stay in this process: they never reach the browser or a log line.

import { createHmac, randomUUID } from "node:crypto";
import type {
  AudioChunk,
  SttAdapter,
  SttAudioInput,
  SttResult,
  TtsAdapter,
  TtsRequest,
  TtsResult,
  VoiceTransport,
} from "@app/shared";
import type { AliyunConfig } from "./aliyun-config.ts";

const TOKEN_URL = "https://nls-meta.cn-shanghai.aliyuncs.com/";
const GATEWAY = "https://nls-gateway-cn-shanghai.aliyuncs.com/stream/v1";
const STATUS_OK = 20000000;
const STATUS_TOKEN_INVALID = 40000001;
const REQUEST_TIMEOUT_MS = 5_000;
const TOKEN_REFRESH_MARGIN_MS = 10 * 60_000;
const SAMPLE_RATE = 16_000;
const WAV_HEADER_BYTES = 44;
/** The one-shot endpoint accepts at most 60 seconds. */
const MAX_PCM_BYTES = 60 * SAMPLE_RATE * 2;
const TTS_VOICE = "xiaoyun";
const TTS_MEMO_LIMIT = 200;

interface GatewayReply {
  status?: number;
  message?: string;
  result?: string;
}

class TokenRejectedError extends Error {}

export interface AliyunClientOptions {
  fetch?: typeof fetch;
  now?: () => number;
}

/** RFC 3986 encoding, which the signature requires (stricter than encodeURIComponent). */
function percentEncode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

async function readReply(response: Response): Promise<GatewayReply> {
  try {
    return (await response.json()) as GatewayReply;
  } catch {
    return {};
  }
}

export class AliyunIsiClient {
  private readonly fetchFn: typeof fetch;
  private readonly now: () => number;
  private token: { value: string; expiresAt: number } | null = null;
  private pending: Promise<string> | null = null;
  private lastToken = "";

  constructor(
    private readonly config: AliyunConfig,
    options: AliyunClientOptions = {},
  ) {
    this.fetchFn = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
  }

  async recognize(wav: Uint8Array): Promise<string> {
    return this.guard("stt", async (token) => {
      const query = new URLSearchParams({
        appkey: this.config.appKey,
        format: "wav",
        sample_rate: String(SAMPLE_RATE),
      });
      const response = await this.send(`${GATEWAY}/asr?${query}`, {
        method: "POST",
        headers: { "x-nls-token": token, "content-type": "application/octet-stream" },
        body: new Uint8Array(wav),
      });
      const reply = await readReply(response);
      this.assertOk(response, reply);
      return reply.result ?? "";
    });
  }

  async synthesize(text: string, speechRate: number): Promise<Uint8Array> {
    return this.guard("tts", async (token) => {
      const response = await this.send(`${GATEWAY}/tts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          appkey: this.config.appKey,
          token,
          text,
          format: "mp3",
          sample_rate: SAMPLE_RATE,
          voice: TTS_VOICE,
          speech_rate: speechRate,
        }),
      });
      if (!response.headers.get("content-type")?.startsWith("audio/")) {
        this.assertOk(response, await readReply(response));
        throw new Error("synthesis returned no audio");
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    });
  }

  private assertOk(response: Response, reply: GatewayReply): void {
    if (reply.status === STATUS_TOKEN_INVALID) throw new TokenRejectedError("token rejected");
    if (!response.ok || reply.status !== STATUS_OK) {
      throw new Error(`HTTP ${response.status} status ${reply.status}: ${reply.message ?? ""}`);
    }
  }

  /**
   * Run one call with a token; a rejected token is replaced once. The turn
   * service swallows adapter errors by design (AC-25), so this is the only
   * place an operator can see why voice is failing.
   */
  private async guard<T>(operation: string, call: (token: string) => Promise<T>): Promise<T> {
    try {
      const token = await this.getToken();
      try {
        return await call(token);
      } catch (error) {
        if (!(error instanceof TokenRejectedError)) throw error;
        // Another call may already have replaced the token we were using.
        if (this.token?.value === token) this.token = null;
        return await call(await this.getToken());
      }
    } catch (error) {
      const message = this.redact(error instanceof Error ? error.message : String(error));
      console.error(JSON.stringify({ event: "voice.provider_error", operation, message }));
      throw new Error(`阿里云语音调用失败（${operation}）：${message}`);
    }
  }

  private async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt - TOKEN_REFRESH_MARGIN_MS > this.now()) {
      return this.token.value;
    }
    this.pending ??= this.issueToken().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  private async issueToken(): Promise<string> {
    const params: Record<string, string> = {
      AccessKeyId: this.config.accessKeyId,
      Action: "CreateToken",
      Format: "JSON",
      RegionId: "cn-shanghai",
      SignatureMethod: "HMAC-SHA1",
      SignatureNonce: randomUUID(),
      SignatureVersion: "1.0",
      Timestamp: new Date(this.now()).toISOString().replace(/\.\d{3}Z$/, "Z"),
      Version: "2019-02-28",
    };
    const query = Object.keys(params)
      .sort()
      .map((key) => `${percentEncode(key)}=${percentEncode(params[key] ?? "")}`)
      .join("&");
    const signature = createHmac("sha1", `${this.config.accessKeySecret}&`)
      .update(`GET&%2F&${percentEncode(query)}`)
      .digest("base64");

    const response = await this.send(
      `${TOKEN_URL}?Signature=${percentEncode(signature)}&${query}`,
      {},
    );
    const body = (await response.json().catch(() => ({}))) as {
      Token?: { Id?: string; ExpireTime?: number };
      Code?: string;
    };
    if (!response.ok || !body.Token?.Id || !body.Token.ExpireTime) {
      throw new Error(`CreateToken HTTP ${response.status} ${body.Code ?? ""}`);
    }
    this.token = { value: body.Token.Id, expiresAt: body.Token.ExpireTime * 1000 };
    this.lastToken = body.Token.Id;
    return body.Token.Id;
  }

  private send(url: string, init: RequestInit): Promise<Response> {
    return this.fetchFn(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  }

  private redact(message: string): string {
    const secrets = [
      this.config.accessKeyId,
      this.config.accessKeySecret,
      this.config.appKey,
      this.lastToken,
    ];
    return secrets
      .filter((secret) => secret.length > 0)
      .reduce((text, secret) => text.replaceAll(secret, "***"), message);
  }
}

/**
 * The service answers SUCCESS with an empty transcript for bytes it cannot
 * decode, which would be indistinguishable from a silent learner. So anything
 * that is not exactly 16 kHz mono 16-bit PCM WAV is refused here.
 */
function assertWav16k(audio: AudioChunk): void {
  const { data } = audio;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const tag = (at: number): string => String.fromCharCode(...data.subarray(at, at + 4));
  const valid =
    audio.encoding === "wav" &&
    data.length > WAV_HEADER_BYTES &&
    tag(0) === "RIFF" &&
    tag(8) === "WAVE" &&
    tag(36) === "data" &&
    view.getUint16(20, true) === 1 &&
    view.getUint16(22, true) === 1 &&
    view.getUint32(24, true) === SAMPLE_RATE &&
    view.getUint16(34, true) === 16;
  if (!valid) throw new Error(`音频必须是 16k 单声道 16 位 WAV，收到 ${audio.encoding}`);
  if (data.length - WAV_HEADER_BYTES > MAX_PCM_BYTES) throw new Error("音频超过 60 秒");
}

export class AliyunSttAdapter implements SttAdapter {
  readonly transport: VoiceTransport = "backend_proxy";

  constructor(private readonly client: AliyunIsiClient) {}

  async transcribe(input: SttAudioInput): Promise<SttResult> {
    try {
      assertWav16k(input.audio);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(JSON.stringify({ event: "voice.bad_audio", message }));
      throw error;
    }
    const transcript = await this.client.recognize(input.audio.data);
    return { transcript, isFinal: true, language: "zh-CN" };
  }
}

/** Speed 1 is rate 0; the service takes -500 (half) to 500. */
function speechRateFor(speed = 1): number {
  return Math.max(-500, Math.min(500, Math.round((speed - 1) * 1000)));
}

export class AliyunTtsAdapter implements TtsAdapter {
  readonly transport: VoiceTransport = "backend_proxy";
  /** Scripted lines repeat constantly; each is billed and waited for once. */
  private readonly memo = new Map<string, Uint8Array>();

  constructor(private readonly client: AliyunIsiClient) {}

  async synthesize(request: TtsRequest): Promise<TtsResult> {
    const rate = speechRateFor(request.speed);
    const key = `${rate}:${request.text}`;
    const known = this.memo.get(key);
    const data = known ?? (await this.client.synthesize(request.text, rate));
    if (!known) {
      const oldest = this.memo.keys().next().value;
      if (this.memo.size >= TTS_MEMO_LIMIT && oldest !== undefined) this.memo.delete(oldest);
      this.memo.set(key, data);
    }
    return { audio: { data, encoding: "mp3" }, format: "mp3", cached: known !== undefined };
  }
}
