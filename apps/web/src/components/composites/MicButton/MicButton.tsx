// Composites layer — the single microphone control for repeat/recap.
//
// 80px circle, primary action colour (DESIGN.md). Listening adds a visible ring
// and a spoken state; colour is never the only signal (AC-UI-7).

import { FiMic } from "react-icons/fi";

export interface MicButtonProps {
  listening?: boolean;
  onToggle?: () => void;
  disabled?: boolean;
  /** Spoken activity noun, e.g. "跟读" or "复述". */
  activity?: string;
}

export function MicButton({
  listening = false,
  onToggle,
  disabled = false,
  activity = "跟读",
}: MicButtonProps) {
  const cue = listening ? `正在听你${activity}` : `可以开始${activity}`;

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={listening}
      aria-label={listening ? "停止录音" : `开始${activity}`}
      data-state={listening ? "listening" : "idle"}
      data-voice-cue={cue}
      onClick={onToggle}
      className={[
        "relative inline-flex size-20 shrink-0 items-center justify-center rounded-full",
        "bg-primary-6 text-neutral-bg-container",
        "transition-transform duration-200 active:scale-[0.98]",
        "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-6",
        "disabled:cursor-not-allowed disabled:bg-neutral-divider disabled:text-neutral-text-disabled",
        listening ? "ring-4 ring-primary-1" : "ring-0",
      ].join(" ")}
    >
      {listening ? (
        <span
          aria-hidden="true"
          className="ring-primary-1 absolute inset-0 animate-ping rounded-full ring-4"
        />
      ) : null}
      <FiMic aria-hidden="true" className="relative text-3xl" />
      <span className="sr-only" aria-live="polite">
        {cue}
      </span>
    </button>
  );
}
