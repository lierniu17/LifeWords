import { describe, expect, it } from "vitest";
import { createEventDeduper, parseAgentEvent } from "./sse.ts";

describe("AC-23 event dedupe", () => {
  it("accepts each id once and drops replayed ids", () => {
    const deduper = createEventDeduper();

    expect(deduper.accept("1")).toBe(true);
    expect(deduper.accept("2")).toBe(true);
    expect(deduper.accept("1")).toBe(false);
    expect(deduper.accept("2")).toBe(false);
    expect(deduper.accept("3")).toBe(true);
    expect(deduper.size).toBe(3);
  });

  it("parses a well-formed AgentEvent", () => {
    const event = parseAgentEvent(
      JSON.stringify({ id: "7", type: "done", at: 1700000000000, lit_words: ["接"] }),
    );

    expect(event).toEqual({ id: "7", type: "done", at: 1700000000000, lit_words: ["接"] });
  });

  it("returns null for malformed frames instead of throwing", () => {
    expect(parseAgentEvent("not json")).toBeNull();
    expect(parseAgentEvent(JSON.stringify({ id: "1" }))).toBeNull();
    expect(parseAgentEvent(JSON.stringify({ id: "1", type: "unknown" }))).toBeNull();
    expect(parseAgentEvent(JSON.stringify([1, 2, 3]))).toBeNull();
  });
});
