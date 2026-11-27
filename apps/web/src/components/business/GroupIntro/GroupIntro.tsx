// Business layer — the once-per-group opening card. It names the group, shows
// the three/four glyphs ahead, and hands control to the learner.

import type { GroupIndex } from "@app/shared";
import { Button } from "../../basics/Button/Button.tsx";
import { WordCard } from "../../composites/WordCard/WordCard.tsx";

export interface GroupIntroProps {
  groupIndex: GroupIndex;
  words: string[];
  description?: string;
  onStart?: () => void;
}

export function GroupIntro({
  groupIndex,
  words,
  description = "跟着读亮，有人叫你 —— 先认这几个字。",
  onStart,
}: GroupIntroProps) {
  const cue = `第 ${groupIndex} 组，${words.length} 个字：${words.join("、")}`;
  // Three words read as one row; four must read as 2×2. A 3+1 wrap makes the
  // fourth card look like an afterthought the learner has to chase.
  const wordLayout =
    words.length >= 4 ? "grid w-fit grid-cols-2 gap-sm" : "flex w-fit flex-wrap gap-sm";

  return (
    <article
      aria-label={`第 ${groupIndex} 组开场`}
      data-group-index={groupIndex}
      data-voice-cue={cue}
      className="border-neutral-text-primary bg-neutral-bg-container flex w-full flex-col gap-md rounded-md border-2 p-md"
    >
      <p className="type-body-md text-neutral-text-secondary" aria-hidden="true">
        第 {groupIndex} 组 · {words.length} 个字
      </p>

      <div
        className={wordLayout}
        data-layout={words.length >= 4 ? "2x2" : "row"}
        aria-hidden="true"
      >
        {words.map((word) => (
          <WordCard key={word} word={word} size="md" variant="pending" />
        ))}
      </div>

      <p className="type-body-lg text-neutral-text-primary">{description}</p>

      <p className="sr-only" aria-live="polite">
        {cue}
      </p>

      <Button size="lg" fullWidth onClick={onStart}>
        开始
      </Button>
    </article>
  );
}
