// Business layer — the lightweight group-end confirmation (AC-14).
//
// Deliberately one panel, one sentence, small cards, and no button: after two
// seconds it continues on its own. The full recap is SessionSummaryGrid, which
// is visibly heavier (large cards, all groups, a title).
//
// The parent may own the timer (`externalTimer`) so the same clock can be
// paused by the spoken brake and honour the manual fallback. The component then
// only renders the window; its own stories keep the self-contained timer.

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
  /** The parent owns the timer (session stage's pause-aware clock). */
  externalTimer?: boolean;
  onContinue?: () => void;
}

export function GroupEndCelebration({
  groupIndex,
  words,
  message,
  autoAdvanceMs = 2000,
  externalTimer = false,
  onContinue,
}: GroupEndCelebrationProps) {
  useEffect(() => {
    if (externalTimer || autoAdvanceMs <= 0) return;
    const timer = setTimeout(() => onContinue?.(), autoAdvanceMs);
    return () => clearTimeout(timer);
  }, [autoAdvanceMs, externalTimer, onContinue]);

  const sentence = message ?? "这几个字你都认得了。";
  const cue = `第 ${groupIndex} 组学完了，${words.length} 个字。马上继续。`;
  // Same rule as the group intro: three words read as one row, four as 2×2.
  const cardLayout =
    words.length >= 4 ? "grid w-fit grid-cols-2 gap-xs" : "flex w-fit flex-wrap gap-xs";

  return (
    <section
      aria-label={`第 ${groupIndex} 组结束`}
      data-group-index={groupIndex}
      data-auto-advance-ms={autoAdvanceMs}
      data-voice-cue={cue}
      className="bg-neutral-bg-layout flex w-full flex-col gap-sm rounded-md p-md"
    >
      <p className="type-body-lg text-neutral-text-primary">{sentence}</p>

      <div
        className={cardLayout}
        data-layout={words.length >= 4 ? "2x2" : "row"}
        aria-hidden="true"
      >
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
