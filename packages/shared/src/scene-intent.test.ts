// Pure scene-intent vocabulary (PRD F02, AC-2).
//
// The endpoint calls this; the browser never decides a match. Enumerating the
// phrases here keeps "what counts as choosing the phone-call scene" in one
// place and makes accidental growth of the vocabulary visible.

import { describe, expect, it } from "vitest";
import { matchSceneIntent, PHONE_CALL_SCENE_ID } from "./content.ts";

describe("matchSceneIntent", () => {
  it.each(["打电话", "我要打电话", "接电话", "电话响了"])(
    "matches the phone-call scene for %s",
    (transcript) => {
      expect(matchSceneIntent(transcript)).toBe(PHONE_CALL_SCENE_ID);
    },
  );

  it.each(["猫", "今天天气", "", "   "])("returns null for %s", (transcript) => {
    expect(matchSceneIntent(transcript)).toBeNull();
  });
});
