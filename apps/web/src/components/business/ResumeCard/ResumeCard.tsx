// Business layer — shown when a learner closes the page and comes back.
//
// AC-24: resume at the *start of the current group*, never mid-word and never
// from the session's first screen. The card says so in words, not just a label.

import type { GroupIndex } from "@app/shared";
import { Button } from "../../basics/Button/Button.tsx";
import { WordCard } from "../../composites/WordCard/WordCard.tsx";

export interface ResumeCardProps {
  groupIndex: GroupIndex;
  words?: string[];
  onResume?: () => void;
}

export function ResumeCard({ groupIndex, words = [], onResume }: ResumeCardProps) {
  const cue = `接着学，从第 ${groupIndex} 组开头接上。`;

  return (
    <article
      aria-label="继续学习"
      data-group-index={groupIndex}
      data-voice-cue={cue}
      className="border-neutral-text-primary bg-neutral-bg-container flex w-full flex-col gap-md rounded-md border-2 p-md"
    >
      <h2 className="type-h2 text-neutral-text-primary">接着学</h2>
      <p className="type-body-lg text-neutral-text-secondary">从第 {groupIndex} 组开头接上。</p>

      {words.length > 0 ? (
        <div className="flex flex-wrap gap-sm" aria-hidden="true">
          {words.map((word) => (
            <WordCard key={word} word={word} size="md" variant="pending" />
          ))}
        </div>
      ) : null}

      <Button size="lg" fullWidth onClick={onResume}>
        继续学
      </Button>

      <p className="sr-only" aria-live="polite">
        {cue}
      </p>
    </article>
  );
}
