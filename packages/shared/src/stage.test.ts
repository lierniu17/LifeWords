import { describe, expect, it } from "vitest";
import { isTeachingStage, nextStage, STAGE_ORDER, stageRank, transitionStage } from "./stage.ts";
import type { TeachingStage } from "./types.ts";

describe("transitionStage — legal advances (AC-5)", () => {
  it("allows the entry move scene_priming -> icon_guided exactly once", () => {
    expect(transitionStage("scene_priming", "icon_guided")).toEqual({
      ok: true,
      from: "scene_priming",
      to: "icon_guided",
      reason: "entry",
    });
  });

  it("allows the two forward moves and labels them advance", () => {
    expect(transitionStage("icon_guided", "text_priority")).toMatchObject({
      ok: true,
      reason: "advance",
    });
    expect(transitionStage("text_priority", "real_interface")).toMatchObject({
      ok: true,
      reason: "advance",
    });
  });
});

describe("transitionStage — every same-stage move is rejected", () => {
  it.each(STAGE_ORDER)("%s -> itself", (stage) => {
    expect(transitionStage(stage, stage)).toMatchObject({
      ok: false,
      reason: "same_stage",
    });
  });
});

describe("transitionStage — skipping is rejected for every non-adjacent pair (AC-5)", () => {
  it.each([
    ["scene_priming", "text_priority"],
    ["scene_priming", "real_interface"],
    ["icon_guided", "real_interface"],
  ] as const)("%s -> %s", (from, to) => {
    const result = transitionStage(from, to);
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ ok: false });
    // From scene_priming only icon_guided is a legal entry; deeper jumps are
    // rejected as illegal entries rather than generic skips.
    expect((result as { reason: string }).reason).toMatch(/skips_stage|illegal_entry/);
  });
});

describe("transitionStage — regression is rejected without rung 3 (AC-5)", () => {
  it.each([
    ["text_priority", "icon_guided"],
    ["real_interface", "icon_guided"],
    ["real_interface", "text_priority"],
    ["icon_guided", "scene_priming"],
  ] as const)("%s -> %s", (from, to) => {
    expect(transitionStage(from, to)).toMatchObject({
      ok: false,
      reason: "regresses_without_fallback",
    });
  });

  it("still rejects a regression when fallback is 1 or 2", () => {
    expect(transitionStage("real_interface", "icon_guided", { fallbackLevel: 1 })).toMatchObject({
      ok: false,
    });
    expect(transitionStage("real_interface", "icon_guided", { fallbackLevel: 2 })).toMatchObject({
      ok: false,
    });
    expect(transitionStage("real_interface", "icon_guided", { fallbackLevel: 0 })).toMatchObject({
      ok: false,
    });
  });
});

describe("transitionStage — rung 3 is the only permitted regression (AC-5, AC-15)", () => {
  it.each(["text_priority", "real_interface"] as const)(
    "%s -> icon_guided is legal at fallback level 3",
    (from) => {
      expect(transitionStage(from, "icon_guided", { fallbackLevel: 3 })).toEqual({
        ok: true,
        from,
        to: "icon_guided",
        reason: "fallback_level_3",
      });
    },
  );

  it("does not turn rung 3 into a licence for other regressions", () => {
    expect(transitionStage("real_interface", "text_priority", { fallbackLevel: 3 })).toMatchObject({
      ok: false,
      reason: "regresses_without_fallback",
    });
    expect(transitionStage("icon_guided", "scene_priming", { fallbackLevel: 3 })).toMatchObject({
      ok: false,
    });
  });

  it("does not let rung 3 skip forward from icon_guided or scene_priming", () => {
    expect(transitionStage("icon_guided", "real_interface", { fallbackLevel: 3 })).toMatchObject({
      ok: false,
      reason: "skips_stage",
    });
    expect(transitionStage("scene_priming", "text_priority", { fallbackLevel: 3 })).toMatchObject({
      ok: false,
      reason: "illegal_entry",
    });
  });
});

describe("transitionStage — unknown stages are refused, not coerced", () => {
  it("rejects an unknown source", () => {
    expect(transitionStage("nope" as TeachingStage, "icon_guided")).toMatchObject({
      ok: false,
      reason: "unknown_stage",
    });
  });

  it("rejects an unknown target", () => {
    expect(transitionStage("icon_guided", "nope" as TeachingStage)).toMatchObject({
      ok: false,
      reason: "unknown_stage",
    });
  });
});

describe("stage helpers", () => {
  it("knows the canonical order", () => {
    expect(STAGE_ORDER).toEqual([
      "scene_priming",
      "icon_guided",
      "text_priority",
      "real_interface",
    ]);
    expect(STAGE_ORDER.map(stageRank)).toEqual([0, 1, 2, 3]);
  });

  it("walks the ladder forward and stops at the end", () => {
    expect(nextStage("scene_priming")).toBe("icon_guided");
    expect(nextStage("icon_guided")).toBe("text_priority");
    expect(nextStage("text_priority")).toBe("real_interface");
    expect(nextStage("real_interface")).toBeNull();
  });

  it("recognises only the four stages", () => {
    for (const stage of STAGE_ORDER) expect(isTeachingStage(stage)).toBe(true);
    expect(isTeachingStage("")).toBe(false);
    expect(isTeachingStage("teaching")).toBe(false);
  });
});
