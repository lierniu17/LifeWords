// Basics layer — "how far along", not an achievement system.
//
// A native <progress> puts the value in the accessibility tree for free; the
// track/fill pseudo-elements are styled in styles.css because utilities cannot
// reach them.

export type ProgressBarVariant = "group" | "phase";

export interface ProgressBarProps {
  variant?: ProgressBarVariant;
  /** 0..1; clamped because an out-of-range value would render a full bar. */
  value: number;
  /** Spoken/equivalent label, e.g. "第 2 组学习进度". */
  label: string;
  className?: string;
}

const HEIGHTS: Record<ProgressBarVariant, string> = {
  group: "h-2",
  phase: "h-1.5",
};

export function ProgressBar({ variant = "group", value, label, className }: ProgressBarProps) {
  const clamped = Math.min(1, Math.max(0, value));
  const percent = Math.round(clamped * 100);

  return (
    <progress
      className={["progress-bar", HEIGHTS[variant], className].filter(Boolean).join(" ")}
      value={clamped}
      max={1}
      aria-label={label}
      aria-valuetext={`${percent}%`}
      data-variant={variant}
      data-voice-cue={`${label}，${percent}%`}
    />
  );
}
