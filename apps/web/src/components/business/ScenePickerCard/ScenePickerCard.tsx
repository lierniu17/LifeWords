// Business layer — knows what a scene is, but fetches nothing. Every input is
// a prop; selecting (by tap or by voice) is the same callback for the caller.

import type { ReactNode } from "react";
import { Icon } from "../../basics/Icon/Icon.tsx";
import { Skeleton } from "../../basics/Skeleton/Skeleton.tsx";

export type ScenePickerCardVariant = "idle" | "loading";

export interface ScenePickerCardProps {
  title: string;
  description: string;
  /** A react-icons element: the scene's meaning anchor. */
  icon?: ReactNode;
  iconLabel?: string;
  /** e.g. "20 分钟，认 15 个字". */
  meta?: string;
  variant?: ScenePickerCardVariant;
  disabled?: boolean;
  onSelect?: () => void;
}

export function ScenePickerCard({
  title,
  description,
  icon,
  iconLabel,
  meta,
  variant = "idle",
  disabled = false,
  onSelect,
}: ScenePickerCardProps) {
  const loading = variant === "loading";
  const cue = loading ? "正在加载场景" : `${title}，${description}`;

  return (
    <button
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      // Idle name comes from the visible text; an aria-label that omitted it
      // would fail label-content-name-mismatch. The loading state has no
      // visible copy, so it gets an explicit name.
      aria-label={loading ? "正在加载场景" : undefined}
      data-variant={variant}
      data-voice-cue={cue}
      onClick={onSelect}
      className={[
        "flex w-full items-start gap-md rounded-md border-2 p-md text-left",
        "transition-transform duration-200 active:scale-[0.99]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-6",
        "disabled:cursor-not-allowed",
        loading
          ? "border-neutral-divider bg-neutral-bg-container"
          : "border-neutral-text-primary bg-neutral-bg-container hover:bg-neutral-bg-layout",
      ].join(" ")}
    >
      {loading ? (
        <Skeleton lines={3} height={22} label="正在加载场景" className="flex-1" />
      ) : (
        <>
          {icon ? (
            <span className="text-neutral-text-primary shrink-0">
              <Icon size={48} label={iconLabel ?? title}>
                {icon}
              </Icon>
            </span>
          ) : null}

          <span className="flex min-w-0 flex-1 flex-col gap-xs">
            <span className="type-h1">{title}</span>
            <span className="type-body-lg text-neutral-text-secondary">{description}</span>
            {meta ? <span className="type-body-md text-neutral-text-secondary">{meta}</span> : null}
          </span>
        </>
      )}
    </button>
  );
}
