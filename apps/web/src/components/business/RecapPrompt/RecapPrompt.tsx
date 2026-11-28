// Business layer — the closing repeat (AC-21).
//
// Nothing here is judged. The prominent control is the mic; the direct-exit is
// an ICON at the bottom-right, because a text button is an empty rectangle to a
// learner who cannot read. The spoken instruction explains the position.

import { FiX } from "react-icons/fi";
import { MicButton } from "../../composites/MicButton/MicButton.tsx";

export interface RecapPromptProps {
  word: string;
  listening?: boolean;
  onToggleListening?: () => void;
  onEnd?: () => void;
  prompt?: string;
}

export function RecapPrompt({
  word,
  listening = false,
  onToggleListening,
  onEnd,
  prompt = "念不出来也没关系，不计入结果。",
}: RecapPromptProps) {
  const cue = `最后一个字：${word}。念不出来也没关系，可以直接结束，点右下角那个。`;

  return (
    <article
      aria-label="收尾复述"
      data-voice-cue={cue}
      className="border-primary-6 bg-neutral-bg-container flex w-full flex-col items-center gap-md rounded-md border-2 p-md"
    >
      <h2 className="type-h2 text-neutral-text-primary text-center">最后一个字，试着念一遍</h2>

      <span data-testid="recap-word" className="type-display text-neutral-text-primary">
        {word}
      </span>

      <MicButton listening={listening} onToggle={onToggleListening} activity="复述" />

      <p className="type-body-lg text-neutral-text-secondary text-center">{prompt}</p>

      {/* The exit is an icon button, never the only path: the mic can also be
          used, and the instruction above names the bottom-right position. */}
      <button
        type="button"
        aria-label="直接结束"
        data-variant="icon"
        onClick={onEnd}
        className="border-neutral-text-primary bg-neutral-bg-container text-neutral-text-primary fixed right-md bottom-md z-30 inline-flex size-16 items-center justify-center rounded-full border-2 transition-transform duration-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-6"
      >
        <FiX aria-hidden="true" className="text-2xl" />
      </button>

      <p className="sr-only" aria-live="polite">
        {cue}
      </p>
    </article>
  );
}
