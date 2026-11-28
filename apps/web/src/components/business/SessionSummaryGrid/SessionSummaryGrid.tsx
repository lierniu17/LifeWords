// Business layer — the full end-of-session recap (AC-20).
//
// Every lit word is shown at the large size. There is deliberately no "where
// next" choice and no suggestion that anything is unfinished. The optional
// replay control is an ICON at the bottom-right; its spoken explanation says so,
// and the voice-command listener also accepts "再听一遍".

import { FiRotateCcw } from "react-icons/fi";
import { WordCard } from "../../composites/WordCard/WordCard.tsx";

export interface SessionSummaryGridProps {
  words: string[];
  title?: string;
  /** Wireframe S5 "再听一遍": starts the spoken recap of all lit words. */
  onReplay?: () => void;
  className?: string;
}

export function SessionSummaryGrid({
  words,
  title = "今天的字都在这里了",
  onReplay,
  className,
}: SessionSummaryGridProps) {
  const cue = `今天点亮了 ${words.length} 个字：${words.join("、")}${
    onReplay ? "。想再听一遍，就说再听一遍，或者点右下角那个。" : ""
  }`;

  return (
    <section
      aria-label="今天的全部点亮"
      data-count={words.length}
      data-voice-cue={cue}
      className={["flex w-full flex-col gap-sm", className].filter(Boolean).join(" ")}
    >
      <h2 className="type-h2 text-neutral-text-primary">{title}</h2>

      <ul className="flex flex-wrap gap-sm">
        {words.map((word) => (
          <li key={word}>
            <WordCard word={word} size="lg" variant="lit" />
          </li>
        ))}
      </ul>

      {onReplay ? (
        <button
          type="button"
          aria-label="再听一遍"
          data-variant="icon"
          onClick={onReplay}
          className="border-neutral-text-primary bg-neutral-bg-container text-neutral-text-primary fixed right-md bottom-md z-30 inline-flex size-16 items-center justify-center rounded-full border-2 transition-transform duration-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-6"
        >
          <FiRotateCcw aria-hidden="true" className="text-2xl" />
        </button>
      ) : null}

      <p className="sr-only" role="status" aria-live="polite" data-voice-cue={cue}>
        {cue}
      </p>
    </section>
  );
}
