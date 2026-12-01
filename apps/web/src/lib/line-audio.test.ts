import { describe, expect, it, vi } from "vitest";
import { createLineAudioLoader } from "./line-audio.ts";

const blob = (text: string) => new Blob([text], { type: "audio/mpeg" });

describe("createLineAudioLoader", () => {
  it("fetches a line once and serves repeats from memory", async () => {
    const fetcher = vi.fn(async (text: string) => blob(text));
    const loader = createLineAudioLoader(fetcher);

    const [a, b] = await Promise.all([loader.load("很好"), loader.load("很好")]);
    const c = await loader.load("很好");

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(c).toBe(a);
  });

  it("stops asking once the Bridge says it has no provider voice", async () => {
    const fetcher = vi.fn(async () => null);
    const loader = createLineAudioLoader(fetcher);

    expect(await loader.load("很好")).toBeNull();
    expect(await loader.load("再听一遍")).toBeNull();

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("does not remember a failure, so the next request retries", async () => {
    const fetcher = vi
      .fn<(text: string) => Promise<Blob | null>>()
      .mockRejectedValueOnce(new Error("503"))
      .mockResolvedValueOnce(blob("ok"));
    const loader = createLineAudioLoader(fetcher);

    expect(await loader.load("很好")).toBeNull();
    expect(await loader.load("很好")).not.toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("evicts the oldest line beyond the limit", async () => {
    const fetcher = vi.fn(async (text: string) => blob(text));
    const loader = createLineAudioLoader(fetcher, 2);

    await loader.load("一");
    await loader.load("二");
    await loader.load("三");
    await loader.load("一");

    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});
