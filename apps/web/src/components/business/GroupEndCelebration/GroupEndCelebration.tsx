// Business layer — the lightweight group-end confirmation (AC-14).
//
// Deliberately one panel, one sentence, small cards, and no button: after two
// seconds it continues on its own. The full recap is SessionSummaryGrid, which
// is visibly heavier (large cards, all groups, a title).

import type { GroupIndex } from "@app/shared";
import { useEffect } from "react";
import { WordCard } from "../../composites/WordCard/WordCard.tsx";

export interface GroupEndCelebrationProps {
  groupIndex: GroupIndex;
  /** Words lit in this group. */
  words: string[];
  message?: string;
  /** DESIGN.md: 2000ms, then continue without a tap. */
  autoAdvanceMs?: number;
  onContinue?: () => void;
}

export function GroupEndCelebration({
  groupIndex,
  words,
  message,
  autoAdvanceMs = 2000,
  onContinue,
}: GroupEndCelebrationProps) {
  useEffect(() => {
    if (autoAdvanceMs <= 0) return;
    const timer = setTimeout(() => onContinue?.(), autoAdvanceMs);
    return () => clearTimeout(timer);
  }, [autoAdvanceMs, onContinue]);

  const sentence = message ?? `这一组，${words.length} 个字，你都见过了。`;
  const cue = `第 ${groupIndex} 组学完了，${words.length} 个字。马上继续。`;

  return (
    <section
      aria-label={`第 ${groupIndex} 组结束`}
      data-group-index={groupIndex}
      data-auto-advance-ms={autoAdvanceMs}
      data-voice-cue={cue}
      className="bg-neutral-bg-layout flex w-full flex-col gap-sm rounded-md p-md"
    >
      <p className="type-body-lg text-neutral-text-primary">{sentence}</p>

      <div className="flex flex-wrap gap-xs" aria-hidden="true">
        {words.map((word) => (
          <WordCard key={word} word={word} size="md" variant="lit" />
        ))}
      </div>

      <p data-testid="auto-continue" className="type-body-md text-neutral-text-secondary">
        马上继续…
      </p>

      <p className="sr-only" aria-live="polite">
        {cue}
      </p>
    </section>
  );
}
