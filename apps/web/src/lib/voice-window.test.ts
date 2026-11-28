import { describe, expect, it } from "vitest";
import { resolveVoiceWindows } from "./voice-window.ts";

describe("resolveVoiceWindows", () => {
  it("closes the mic while waiting for the learner (static screen)", () => {
    expect(resolveVoiceWindows({ agentSpeaking: false, autoWindowActive: false })).toEqual({
      mic: false,
      commands: false,
    });
  });

  it("holds the mic but records no command while the agent speaks", () => {
    expect(resolveVoiceWindows({ agentSpeaking: true, autoWindowActive: false })).toEqual({
      mic: true,
      commands: false,
    });
  });

  it("holds the mic and classifies clips during the countdown", () => {
    expect(resolveVoiceWindows({ agentSpeaking: false, autoWindowActive: true })).toEqual({
      mic: true,
      commands: true,
    });
  });

  it("mutes commands when a countdown overlaps the agent's line", () => {
    expect(resolveVoiceWindows({ agentSpeaking: true, autoWindowActive: true })).toEqual({
      mic: true,
      commands: false,
    });
  });

  it("opens a command window in the post-barge-in grace", () => {
    expect(
      resolveVoiceWindows({ agentSpeaking: false, autoWindowActive: false, postInterrupt: true }),
    ).toEqual({ mic: true, commands: true });
  });

  it("never classifies the agent's own voice, even inside a grace window", () => {
    expect(
      resolveVoiceWindows({ agentSpeaking: true, autoWindowActive: false, postInterrupt: true }),
    ).toEqual({ mic: true, commands: false });
  });

  it("keeps the mic open across the speech-to-countdown handoff", () => {
    const duringSpeech = resolveVoiceWindows({ agentSpeaking: true, autoWindowActive: true });
    const atHandoff = resolveVoiceWindows({ agentSpeaking: false, autoWindowActive: true });
    expect(duringSpeech.mic).toBe(true);
    expect(atHandoff.mic).toBe(true);
    expect(atHandoff.commands).toBe(true);
  });

  it("does not open a command window in manual mode (no countdown)", () => {
    expect(resolveVoiceWindows({ agentSpeaking: false, autoWindowActive: false })).toMatchObject({
      commands: false,
    });
  });
});
