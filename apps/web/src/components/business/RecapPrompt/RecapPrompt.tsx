// Business layer — the closing repeat (AC-21).
//
// Nothing here is judged. The prominent control is the mic; "直接结束" is a
// deliberately secondary ghost exit so a tired learner is never trapped.

import { Button } from "../../basics/Button/Button.tsx";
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
  const cue = `最后一个字：${word}。念不出来也没关系，可以直接结束。`;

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

      {/* Secondary exit: ghost, never the only path but always reachable. */}
      <Button variant="ghost" size="md" onClick={onEnd}>
        直接结束
      </Button>

      <p className="sr-only" aria-live="polite">
        {cue}
      </p>
    </article>
  );
}
