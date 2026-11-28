import { describe, expect, it } from "vitest";
import { detectStopIntent } from "./stop-intent.ts";

describe("AC-22 user-initiated stop", () => {
  it("recognises the phrases the spec names", () => {
    expect(detectStopIntent("不学了")).toBe(true);
    expect(detectStopIntent("我累了")).toBe(true);
    expect(detectStopIntent("今天先到这儿吧")).toBe(true);
  });

  it("ignores ordinary answers and silence", () => {
    expect(detectStopIntent("接")).toBe(false);
    expect(detectStopIntent("")).toBe(false);
    expect(detectStopIntent("这个字我认得")).toBe(false);
  });
});
