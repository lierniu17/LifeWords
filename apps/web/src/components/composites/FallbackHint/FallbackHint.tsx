// Composites layer — the hint strip for the three fallback rungs.
//
// The rung is shown as three dots (filled up to the active one) so the level is
// also structural, not only a sentence (AC-UI-8). The copy is spoken too.

import { FiImage, FiMinimize2, FiZoomIn } from "react-icons/fi";

export type FallbackHintLevel = 1 | 2 | 3;

export interface FallbackHintProps {
  level: FallbackHintLevel;
  message: string;
  /**
   * Hide the sentence and keep only the rung marks. Use it when the same line
   * is already on the card below: printing it twice pushed the answer tiles
   * off a 390×844 screen. The line is still announced and spoken.
   */
  compact?: boolean;
}

const STYLES: Record<FallbackHintLevel, string> = {
  1: "bg-primary-1 text-primary-7",
  2: "bg-status-warning-1 text-status-warning-7",
  3: "bg-secondary-1 text-secondary-7",
};

const ICONS = {
  1: FiZoomIn,
  2: FiMinimize2,
  3: FiImage,
} as const;

export function FallbackHint({ level, message, compact = false }: FallbackHintProps) {
  const Icon = ICONS[level];
  const cue = `第 ${level} 级提示：${message}`;

  return (
    <div
      role="status"
      aria-live="polite"
      data-fallback-level={level}
      data-voice-cue={cue}
      className={["flex items-start gap-sm rounded-sm p-sm", STYLES[level]].join(" ")}
    >
      <Icon aria-hidden="true" className="mt-1 shrink-0 text-2xl" />

      <div className={compact ? "flex items-center self-center" : "flex flex-col gap-xs"}>
        <div aria-hidden="true" className="flex items-center gap-xs">
          {[1, 2, 3].map((rung) => (
            <span
              key={rung}
              data-rung={rung}
              data-active={rung <= level ? "true" : "false"}
              className={[
                "inline-block size-2 rounded-full",
                rung <= level ? "bg-current" : "bg-current opacity-30",
              ].join(" ")}
            />
          ))}
        </div>
        {compact ? (
          <span className="sr-only">{message}</span>
        ) : (
          <p className="type-body-md font-semibold">{message}</p>
        )}
      </div>
    </div>
  );
}
