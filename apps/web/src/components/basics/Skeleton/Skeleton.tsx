// Basics layer — loading placeholder that traces the real structure.
//
// DESIGN.md §4: an empty/skeleton screen is a complete screen, not "a grey
// box". Callers stack lines to match what is about to appear; no spinner.

import { useMemo } from "react";

export interface SkeletonProps {
  /** Number of stacked bars, e.g. 3 for a title + two body lines. */
  lines?: number;
  /** Bar height in px. */
  height?: number;
  width?: string | number;
  /** Spoken while loading; also what a screen reader hears instead of bars. */
  label?: string;
  className?: string;
}

export function Skeleton({
  lines = 1,
  height = 24,
  width = "100%",
  label = "正在加载",
  className,
}: SkeletonProps) {
  // Bars are decorative and never reordered. A generated id keeps React keys
  // stable without using the array index, which Biome rejects as a key.
  const barIds = useMemo(
    () => Array.from({ length: Math.max(1, lines) }, () => crypto.randomUUID()),
    [lines],
  );

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-voice-cue={label}
      className={["flex w-full flex-col gap-sm", className].filter(Boolean).join(" ")}
    >
      {barIds.map((id) => (
        <div
          key={id}
          aria-hidden="true"
          data-testid="skeleton-bar"
          style={{ width, height }}
          className="rounded-sm bg-neutral-divider animate-pulse"
        />
      ))}
    </div>
  );
}
