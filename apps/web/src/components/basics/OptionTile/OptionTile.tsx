// Basics layer — one candidate glyph. Knows nothing about "listening" or
// "fallback"; callers pass a visual state.

import type { ButtonHTMLAttributes } from "react";

export type OptionTileState = "default" | "selected" | "narrowed" | "answered-correct";
export type OptionTileSize = "lg" | "md";

export interface OptionTileProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  /** The candidate glyph itself. A single character is the normal case. */
  children: string;
  state?: OptionTileState;
  size?: OptionTileSize;
}

const STATES: Record<OptionTileState, string> = {
  default: "bg-neutral-bg-container text-neutral-text-primary border-neutral-border",
  selected: "bg-primary-1 text-primary-6 border-primary-6 font-bold",
  narrowed: "bg-neutral-bg-container text-neutral-text-primary border-primary-6",
  "answered-correct": "bg-status-success-1 text-status-success-6 border-status-success-6",
};

// AC-UI-4 / §4: 136x136 normally, 128x128 at the 320px floor. The width is
// capped by the viewport minus 48px of page padding and the 16px gap, so a
// 320px screen yields (320 - 64) / 2 = 128px without a breakpoint. This is the
// only place a viewport length is allowed: the shrink is a hard requirement.
const FLUID_WIDTH = "w-[min(136px,calc((100vw-64px)/2))]";
const SIZES: Record<OptionTileSize, string> = {
  lg: `${FLUID_WIDTH} aspect-square type-display`,
  md: `${FLUID_WIDTH} h-24 type-h1`,
};

function voiceCue(glyph: string, state: OptionTileState): string {
  switch (state) {
    case "selected":
      return `已选中：${glyph}`;
    case "answered-correct":
      return `${glyph}，选对了`;
    case "narrowed":
      return `候选：${glyph}`;
    default:
      return glyph;
  }
}

export function OptionTile({
  children,
  state = "default",
  size = "lg",
  disabled,
  type = "button",
  ...rest
}: OptionTileProps) {
  const cue = voiceCue(children, state);
  const announces = state === "selected" || state === "answered-correct";

  return (
    <button
      type={type}
      disabled={disabled}
      aria-label={children}
      aria-pressed={state === "selected"}
      data-state={state}
      data-voice-cue={cue}
      className={[
        "inline-flex shrink-0 items-center justify-center rounded-md border-2",
        "transition-transform duration-200 active:scale-[0.97]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-6",
        "disabled:cursor-not-allowed disabled:opacity-60",
        STATES[state],
        SIZES[size],
      ].join(" ")}
      {...rest}
    >
      <span aria-hidden="true">{children}</span>
      {/* AC-UI-7: selection and correctness are announced, not merely painted.
          aria-label above keeps the button's own name to the single glyph. */}
      <span className="sr-only" aria-live={announces ? "polite" : undefined}>
        {cue}
      </span>
    </button>
  );
}
