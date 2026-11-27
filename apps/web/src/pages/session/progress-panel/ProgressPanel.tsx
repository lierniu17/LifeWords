// Layer two of AC-UI-1 (thin progress bar) and the desktop "today's lit" rail.
//
// The bar only speaks "how far", never "how good": the label names the group,
// the stage and the word, and the value is derived from the engine state.

import { ProgressBar } from "../../../components/basics/ProgressBar/ProgressBar.tsx";
import { WordCard } from "../../../components/composites/WordCard/WordCard.tsx";
import type { SessionEngineState } from "../../../lib/session-engine-types.ts";
import { currentGroup, groupProgress } from "../../../lib/session-selectors.ts";

export function progressLabel(state: SessionEngineState): string {
  const group = currentGroup(state);
  const stageNumber = state.stage === "icon_guided" ? 1 : state.stage === "text_priority" ? 2 : 3;
  const count = group?.words.length ?? 0;
  return `第 ${state.groupIndex} 组 · 第 ${stageNumber}/3 阶段 · 字 ${state.wordIndex + 1}/${count}`;
}

export function GroupProgress({ state }: { state: SessionEngineState }) {
  return <ProgressBar variant="group" value={groupProgress(state)} label={progressLabel(state)} />;
}

export function LitStrip({ state }: { state: SessionEngineState }) {
  return (
    <aside aria-label="今天点亮" className="flex w-full flex-col gap-sm">
      <h2 className="type-body-md text-neutral-text-secondary">今天点亮</h2>
      <div className="flex flex-wrap gap-xs">
        {state.litWords.length === 0 ? (
          <p className="type-body-md text-neutral-text-secondary">还没有点亮的字</p>
        ) : (
          state.litWords.map((word) => <WordCard key={word} word={word} size="md" variant="lit" />)
        )}
      </div>
    </aside>
  );
}
