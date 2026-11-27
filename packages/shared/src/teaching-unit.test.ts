import { describe, expect, it } from "vitest";
import {
  buildScenePrimingUnit,
  buildTeachingUnit,
  PHONE_CALL_SCENE_ID,
  SCENE_PRIMING_UNIT_ID,
  wordAt,
} from "./content.ts";

describe("teaching unit builders", () => {
  it("builds a scene-priming unit that teaches no word and expects free speech", () => {
    const unit = buildScenePrimingUnit(PHONE_CALL_SCENE_ID);
    expect(unit.unit_id).toBe(SCENE_PRIMING_UNIT_ID);
    expect(unit.stage).toBe("scene_priming");
    expect(unit.expected_response).toEqual({ type: "free_speech" });
    expect(unit.agent_script.length).toBeGreaterThan(0);
  });

  it("returns null for scene priming through the word builder", () => {
    expect(
      buildTeachingUnit(PHONE_CALL_SCENE_ID, { groupIndex: 1, wordIndex: 0 }, "scene_priming"),
    ).toBeNull();
  });

  it("builds an icon-guided unit that asks for a repeat", () => {
    const unit = buildTeachingUnit(
      PHONE_CALL_SCENE_ID,
      { groupIndex: 1, wordIndex: 0 },
      "icon_guided",
    );
    expect(unit?.stage).toBe("icon_guided");
    expect(unit?.expected_response).toEqual({ type: "repeat_word", target: "谁" });
    expect(unit?.visual_asset_refs).toContain("asset_image_word_谁");
  });

  it("builds a four-option ear-to-glyph unit at text_priority and real_interface", () => {
    for (const stage of ["text_priority", "real_interface"] as const) {
      const unit = buildTeachingUnit(PHONE_CALL_SCENE_ID, { groupIndex: 2, wordIndex: 1 }, stage);
      expect(unit?.stage).toBe(stage);
      expect(unit?.expected_response.type).toBe("identify_from_options");
      if (unit?.expected_response.type === "identify_from_options") {
        expect(unit.expected_response.options).toHaveLength(4);
        expect(unit.expected_response.options).toContain("喂");
      }
    }
  });

  it("uses the real screenshot asset at real_interface", () => {
    const unit = buildTeachingUnit(
      PHONE_CALL_SCENE_ID,
      { groupIndex: 3, wordIndex: 2 },
      "real_interface",
    );
    expect(unit?.visual_asset_refs).toContain("asset_ui_screenshot_话");
  });

  it("is deterministic and stage-specific in its unit id", () => {
    const a = buildTeachingUnit(
      PHONE_CALL_SCENE_ID,
      { groupIndex: 4, wordIndex: 3 },
      "text_priority",
    );
    const b = buildTeachingUnit(
      PHONE_CALL_SCENE_ID,
      { groupIndex: 4, wordIndex: 3 },
      "text_priority",
    );
    expect(a?.unit_id).toBe(b?.unit_id);
    expect(a?.unit_id).toContain("text_priority");
  });

  it("returns null outside the word groups", () => {
    expect(
      buildTeachingUnit(PHONE_CALL_SCENE_ID, { groupIndex: 5, wordIndex: 0 }, "icon_guided"),
    ).toBeNull();
    expect(
      buildTeachingUnit(PHONE_CALL_SCENE_ID, { groupIndex: 1, wordIndex: 99 }, "icon_guided"),
    ).toBeNull();
    expect(wordAt({ groupIndex: 5, wordIndex: 0 })).toBeUndefined();
  });
});
