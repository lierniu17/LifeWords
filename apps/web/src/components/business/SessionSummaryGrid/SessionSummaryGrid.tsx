// Business layer — the full end-of-session recap (AC-20).
//
// Every lit word is shown at the large size. There is deliberately no "where
// next" choice and no suggestion that anything is unfinished. The optional
// replay callback exists so the page can start the spoken review; the component
// itself never plays audio.

import { FiVolume2 } from "react-icons/fi";
import { Button } from "../../basics/Button/Button.tsx";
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
  const cue = `今天点亮了 ${words.length} 个字：${words.join("、")}`;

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
        <div>
          <Button variant="ghost" size="md" icon={<FiVolume2 />} onClick={onReplay}>
            再听一遍
          </Button>
        </div>
      ) : null}

      <p className="sr-only" role="status" aria-live="polite" data-voice-cue={cue}>
        {cue}
      </p>
    </section>
  );
}
