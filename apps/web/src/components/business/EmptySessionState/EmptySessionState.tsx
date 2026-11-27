// Business layer — the zero-words session end.
//
// DELIBERATE WORDING CONSTRAINT: never "未完成", never a promise about "下次".
// This is a complete end, not a failure screen (AC-20, AC-22).

import { Button } from "../../basics/Button/Button.tsx";

export interface EmptySessionStateProps {
  onRetry?: () => void;
  message?: string;
}

export function EmptySessionState({
  onRetry,
  message = "一个字都没点亮，也没关系。",
}: EmptySessionStateProps) {
  const cue = `今天先到这儿。${message}`;

  return (
    <section
      aria-label="本次会话结束"
      data-voice-cue={cue}
      className="bg-neutral-bg-layout flex w-full flex-col items-center gap-md rounded-lg p-lg text-center"
    >
      <h2 className="type-h1 text-neutral-text-primary">今天先到这儿</h2>
      <p className="type-body-lg text-neutral-text-secondary">{message}</p>

      <Button variant="secondary" size="md" onClick={onRetry}>
        再试一次
      </Button>

      <p className="sr-only" aria-live="polite">
        {cue}
      </p>
    </section>
  );
}
