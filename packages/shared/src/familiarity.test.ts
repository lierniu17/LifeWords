import { describe, expect, it } from "vitest";
import { classifyFamiliarity } from "./familiarity.ts";

describe("classifyFamiliarity (scene_priming probe)", () => {
  it.each(["会", "我会", "经常打", "常打电话", "熟", "很熟"])(
    "treats %s as familiar",
    (transcript) => {
      expect(classifyFamiliarity(transcript)).toBe("familiar");
    },
  );

  it.each(["不", "不会", "没有", "不清楚", "没打过", "不怎么会"])(
    "treats %s as unfamiliar",
    (transcript) => {
      expect(classifyFamiliarity(transcript)).toBe("unfamiliar");
    },
  );

  it.each(["", "   ", "接", "听不清", "今天天气"])("defaults %s to unfamiliar", (transcript) => {
    expect(classifyFamiliarity(transcript)).toBe("unfamiliar");
  });

  it("checks the unfamiliar phrases before the familiar ones ('不会' is not '会')", () => {
    expect(classifyFamiliarity("不会")).toBe("unfamiliar");
  });
});
