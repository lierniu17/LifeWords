// Aliyun ISI adapter — recorded HTTP shapes, no network. Response bodies below
// were captured from the live service on 2026-11-30.

import { describe, expect, it } from "vitest";
import { readAliyunConfig } from "../src/voice/aliyun-config.ts";
import { AliyunIsiClient, AliyunSttAdapter, AliyunTtsAdapter } from "../src/voice/aliyun-isi.ts";

const config = { accessKeyId: "ak-id", accessKeySecret: "ak-secret", appKey: "app-key" };
const NOW = 1_800_000_000_000;

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response>;

function setup(handlers: { asr?: Handler; tts?: Handler; token?: Handler } = {}) {
  const calls: { url: URL; init: RequestInit }[] = [];
  let now = NOW;
  let issued = 0;
  const fetchFn = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    if (url.hostname.startsWith("nls-meta")) {
      if (handlers.token) return handlers.token(url, init);
      issued += 1;
      return Response.json({ Token: { Id: `token-${issued}`, ExpireTime: now / 1000 + 3600 } });
    }
    const handler = url.pathname.endsWith("/asr") ? handlers.asr : handlers.tts;
    if (!handler) throw new Error(`unexpected ${url.pathname}`);
    return handler(url, init);
  };
  const client = new AliyunIsiClient(config, { fetch: fetchFn as typeof fetch, now: () => now });
  return {
    stt: new AliyunSttAdapter(client),
    tts: new AliyunTtsAdapter(client),
    calls,
    tokens: () => issued,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

function wav(options: { rate?: number; channels?: number; bits?: number; seconds?: number } = {}) {
  const { rate = 16_000, channels = 1, bits = 16, seconds = 0.5 } = options;
  const size = Math.floor(rate * seconds) * channels * (bits / 8);
  const b = Buffer.alloc(44 + size);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + size, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(channels, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE((rate * channels * bits) / 8, 28);
  b.writeUInt16LE((channels * bits) / 8, 32);
  b.writeUInt16LE(bits, 34);
  b.write("data", 36);
  b.writeUInt32LE(size, 40);
  return { data: new Uint8Array(b), encoding: "wav" as const };
}

const ok = (result: string) => () =>
  Response.json({ task_id: "t", result, status: 20000000, message: "SUCCESS" });
const denied = () =>
  Response.json(
    { result: "", status: 40000001, message: "Meta:ACCESS_DENIED:The token 'x' is invalid!" },
    { status: 400 },
  );

describe("recognition", () => {
  it("posts 16k wav and returns the transcript without inventing a confidence", async () => {
    const s = setup({ asr: ok("打电话") });
    const result = await s.stt.transcribe({ audio: wav() });

    expect(result).toEqual({ transcript: "打电话", isFinal: true, language: "zh-CN" });
    const call = s.calls[1];
    expect(call?.url.searchParams.get("format")).toBe("wav");
    expect(call?.url.searchParams.get("sample_rate")).toBe("16000");
    expect(call?.url.searchParams.get("appkey")).toBe("app-key");
    expect(new Headers(call?.init.headers).get("x-nls-token")).toBe("token-1");
  });

  it("returns an empty transcript for silence: heard nothing is not an outage", async () => {
    expect((await setup({ asr: ok("") }).stt.transcribe({ audio: wav() })).transcript).toBe("");
  });

  // The service answers SUCCESS + "" for bytes it cannot decode, so a wrong
  // format would look like a learner who never speaks.
  it.each([
    ["webm", { data: new Uint8Array(Buffer.from("x")), encoding: "webm-opus" as const }],
    ["unknown", { data: new Uint8Array(Buffer.from("x")), encoding: "unknown" as const }],
    ["not a wav", { data: new Uint8Array(Buffer.from("audio")), encoding: "wav" as const }],
    ["wav bytes labelled webm", { ...wav(), encoding: "webm-opus" as const }],
    ["48k", wav({ rate: 48_000 })],
    ["stereo", wav({ channels: 2 })],
    ["8 bit", wav({ bits: 8 })],
    ["over 60s", wav({ seconds: 61 })],
    ["no samples", wav({ seconds: 0 })],
  ])("rejects %s audio before calling the service", async (_name, audio) => {
    const s = setup({ asr: ok("") });
    await expect(s.stt.transcribe({ audio })).rejects.toThrow(/音频/);
    expect(s.calls).toHaveLength(0);
  });

  it.each([
    ["http error", () => new Response("bad gateway", { status: 502 })],
    ["business error", () => Response.json({ status: 40000005, message: "too many" })],
  ])("throws on %s so the turn service can retry", async (_name, asr) => {
    await expect(setup({ asr }).stt.transcribe({ audio: wav() })).rejects.toThrow();
  });
});

describe("token", () => {
  it("is shared by concurrent calls and reused until close to expiry", async () => {
    const s = setup({ asr: ok("接") });
    await Promise.all([s.stt.transcribe({ audio: wav() }), s.stt.transcribe({ audio: wav() })]);
    await s.stt.transcribe({ audio: wav() });
    expect(s.tokens()).toBe(1);

    s.advance(3_600_000 - 60_000);
    await s.stt.transcribe({ audio: wav() });
    expect(s.tokens()).toBe(2);
  });

  it("is refreshed once when rejected", async () => {
    let n = 0;
    const s = setup({
      asr: () => {
        n += 1;
        return n === 1 ? denied() : ok("接")();
      },
    });
    expect((await s.stt.transcribe({ audio: wav() })).transcript).toBe("接");
    expect(s.tokens()).toBe(2);
  });

  it("does not loop when a fresh token is rejected too", async () => {
    const s = setup({ asr: denied });
    await expect(s.stt.transcribe({ audio: wav() })).rejects.toThrow();
    expect(s.tokens()).toBe(2);
  });

  it("a failed issue is not cached", async () => {
    let n = 0;
    const s = setup({
      asr: ok("接"),
      token: () => {
        n += 1;
        return n === 1
          ? new Response("oops", { status: 503 })
          : Response.json({ Token: { Id: "t", ExpireTime: NOW / 1000 + 3600 } });
      },
    });
    await expect(s.stt.transcribe({ audio: wav() })).rejects.toThrow();
    expect((await s.stt.transcribe({ audio: wav() })).transcript).toBe("接");
  });

  it("signs the request and never sends the secret", async () => {
    const s = setup({ asr: ok("接") });
    await s.stt.transcribe({ audio: wav() });
    expect(s.calls[0]?.url.searchParams.get("Signature")).toMatch(/^[A-Za-z0-9+/]{27}=$/);
    for (const call of s.calls) expect(call.url.href).not.toContain("ak-secret");
  });

  it("keeps secrets and tokens out of error messages", async () => {
    const asr = () =>
      Response.json({ status: 40000000, message: "bad token-1 ak-secret ak-id app-key" });
    const error = await setup({ asr })
      .stt.transcribe({ audio: wav() })
      .catch((e: Error) => e.message);
    expect(error).not.toMatch(/token-1|ak-secret|ak-id|app-key/);
  });
});

describe("synthesis", () => {
  const mp3 = () =>
    new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/mpeg" } });

  it("returns mp3 and synthesises a repeated line only once", async () => {
    const s = setup({ tts: mp3 });
    const first = await s.tts.synthesize({ text: "很好" });
    expect(first).toMatchObject({ format: "mp3", cached: false });
    expect([...first.audio.data]).toEqual([1, 2, 3]);

    expect((await s.tts.synthesize({ text: "很好" })).cached).toBe(true);
    await s.tts.synthesize({ text: "很好", speed: 0.75 });
    expect(s.calls.filter((c) => c.url.pathname.endsWith("/tts"))).toHaveLength(2);
  });

  it.each([
    [undefined, 0],
    [1, 0],
    [0.5, -500],
    [0.75, -250],
    [2, 500],
    [9, 500],
  ])("speed %s -> speech_rate %i", async (speed, rate) => {
    const s = setup({ tts: mp3 });
    await s.tts.synthesize({ text: "很好", speed });
    expect(JSON.parse(String(s.calls[1]?.init.body)).speech_rate).toBe(rate);
  });

  it("throws when the service answers JSON instead of audio", async () => {
    const tts = () => Response.json({ status: 40000000, message: "no" });
    await expect(setup({ tts }).tts.synthesize({ text: "很好" })).rejects.toThrow();
  });
});

describe("readAliyunConfig", () => {
  it("names every missing variable and no value", () => {
    expect(() =>
      readAliyunConfig({ ALIYUN_ACCESS_KEY_ID: "visible", ALIYUN_NLS_APPKEY: " " }),
    ).toThrow(/^(?!.*visible).*ALIYUN_ACCESS_KEY_SECRET.*ALIYUN_NLS_APPKEY/);
  });

  it("reads the three values", () => {
    expect(
      readAliyunConfig({
        ALIYUN_ACCESS_KEY_ID: "a",
        ALIYUN_ACCESS_KEY_SECRET: "b",
        ALIYUN_NLS_APPKEY: "c",
      }),
    ).toEqual({ accessKeyId: "a", accessKeySecret: "b", appKey: "c" });
  });
});
