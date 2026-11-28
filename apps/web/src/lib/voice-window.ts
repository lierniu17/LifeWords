// When may the voice-command listener hold the microphone?
//
// The product opens the mic in exactly two windows:
//   * while the agent is speaking (AC-19 barge-in needs it), and
//   * while an auto-advance countdown is running (the spoken brake needs it).
// Everywhere else — waiting for a tap, the learner looking at the glyphs — the
// mic is released so the OS/browser indicator goes out.
//
// `mic` is the OS-level window; `commands` is the narrower window in which a
// clip is actually classified. The mic is held (but not recording) while the
// agent speaks, because the agent's own line can contain teaching words and
// must never become a command. A countdown that overlaps the agent's line
// (the word-complete pane) is therefore still a hold-only window; the brake
// commands are heard in the silence after the line, which is where the 3s/8s
// windows live.
//
// A barge-in opens a third, short window: the 2.5s grace after the learner
// talks over the agent. Playback has stopped, so classification is safe, and
// this is exactly the moment a "等一下" is most likely to be said.

export interface VoiceWindowInput {
  /** Any agent speech is currently playing (scripted line or recap). */
  agentSpeaking: boolean;
  /** A progression countdown is running (including a paused/braked one). */
  autoWindowActive: boolean;
  /**
   * The 2.5s grace after a barge-in. The agent has been silenced, so this is
   * where a "等一下" said over the line is finally classified.
   */
  postInterrupt?: boolean;
}

export interface VoiceWindows {
  /** Acquire and hold the microphone. */
  mic: boolean;
  /** Run the speech-band VAD and post a short clip for classification. */
  commands: boolean;
}

export function resolveVoiceWindows(input: VoiceWindowInput): VoiceWindows {
  const postInterrupt = input.postInterrupt ?? false;
  return {
    mic: input.agentSpeaking || input.autoWindowActive || postInterrupt,
    // The agent's own voice is never classified, even if a grace window and
    // a counting step happen to overlap.
    commands: !input.agentSpeaking && (input.autoWindowActive || postInterrupt),
  };
}
