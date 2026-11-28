import { describe, expect, it } from "vitest";
import { classifyVoiceCommand } from "./voice-command.ts";

describe("classifyVoiceCommand", () => {
  it.each(["等一下", "我看看", "等一下我看看", "等等，让我想想"])(
    "treats %s as the brake",
    (transcript) => {
      expect(classifyVoiceCommand(transcript)).toBe("wait");
    },
  );

  it.each(["累了", "我累了", "不学了", "先到这儿"])("treats %s as fatigue", (transcript) => {
    expect(classifyVoiceCommand(transcript)).toBe("fatigue");
  });

  it.each(["再听一遍", "我想再听", "重听"])("treats %s as replay", (transcript) => {
    expect(classifyVoiceCommand(transcript)).toBe("replay");
  });

  it.each(["接", "谁", ""])("ignores %s", (transcript) => {
    expect(classifyVoiceCommand(transcript)).toBe("none");
  });

  it("lets a delay phrase win over another command", () => {
    expect(classifyVoiceCommand("等一下，再听一遍")).toBe("wait");
  });
});
