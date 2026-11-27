// Composites layer — lays candidate tiles out as 2x2 (four options) or 1x2
// (fallback level 2's narrowed pair). Gap is fixed at 16px (DESIGN.md).

import { OptionTile, type OptionTileState } from "../../basics/OptionTile/OptionTile.tsx";

export interface OptionGridItem {
  value: string;
  state?: OptionTileState;
  disabled?: boolean;
}

export type OptionGridFallbackLevel = 0 | 1 | 2 | 3;

export interface OptionGridProps {
  options: OptionGridItem[];
  onSelect?: (value: string) => void;
  disabled?: boolean;
  /** Only changes the spoken cue and the structural marker; the caller is
   * responsible for passing the narrowed pair at level 2. */
  fallbackLevel?: OptionGridFallbackLevel;
  label?: string;
}

export function OptionGrid({
  options,
  onSelect,
  disabled = false,
  fallbackLevel = 0,
  label = "候选字",
}: OptionGridProps) {
  const cue =
    fallbackLevel > 0
      ? `${label}，第 ${fallbackLevel} 级提示，${options.length} 个候选`
      : `${label}，${options.length} 个候选`;

  return (
    <fieldset
      aria-label={`${label}，${options.length} 个`}
      data-count={options.length}
      data-fallback-level={fallbackLevel}
      data-voice-cue={cue}
      className="m-0 grid w-fit min-w-0 grid-cols-2 gap-sm border-0 p-0"
    >
      {options.map((option) => (
        <OptionTile
          key={option.value}
          state={option.state}
          disabled={disabled || option.disabled}
          onClick={() => onSelect?.(option.value)}
        >
          {option.value}
        </OptionTile>
      ))}
    </fieldset>
  );
}
