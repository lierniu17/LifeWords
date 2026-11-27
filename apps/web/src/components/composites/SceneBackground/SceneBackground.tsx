// Composites layer — the persistent "incoming call" backdrop.
//
// This is the scene-continuity carrier: the session never leaves this screen,
// teaching cards float on top of it. It is deliberately not interactive — the
// answer/decline shapes are visual context, so they are hidden from the
// accessibility tree and the whole region is named instead (AC-UI-1, AC-UI-7).

import type { ReactNode } from "react";
import { FiBatteryCharging, FiPhoneCall, FiPhoneOff, FiUser, FiWifi } from "react-icons/fi";

export type SceneBackgroundVariant = "active" | "dimmed";

export interface SceneBackgroundProps {
  /** The caller's name; DESIGN.md §4 says this line truncates, never wraps. */
  callerName?: string;
  variant?: SceneBackgroundVariant;
  className?: string;
  /**
   * Layer-2 slot between the status bar and the call content (AC-UI-1: status
   * bar → thin progress bar → call background → floating card). The session
   * page passes a ProgressBar here; batch 3's own stories leave it empty.
   */
  headerSlot?: ReactNode;
}

export function SceneBackground({
  callerName = "妈妈",
  variant = "active",
  className,
  headerSlot,
}: SceneBackgroundProps) {
  const dimmed = variant === "dimmed";
  const cue = dimmed ? `${callerName}来电，画面已淡出` : `${callerName}来电`;

  return (
    <section
      aria-label={`来电界面：${cue}`}
      data-variant={variant}
      data-voice-cue={cue}
      className={[
        "mx-auto w-full max-w-[390px] overflow-hidden rounded-lg border-2",
        "border-neutral-border bg-neutral-bg-container",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Status bar is part of the background layer (AC-UI-1), not a control. */}
      <div
        aria-hidden="true"
        className="text-neutral-text-primary flex items-center justify-between px-md pt-sm type-body-md"
      >
        <span>9:41</span>
        <span className="flex items-center gap-xs">
          <FiWifi />
          <FiBatteryCharging />
        </span>
      </div>

      {headerSlot ? <div className="px-md pt-xs">{headerSlot}</div> : null}

      <div className="flex flex-col items-center gap-md px-lg pb-xl pt-md">
        {/* Dimming is applied to the decorative shapes only. Fading the caller
            name to 40% would drop it under the 4.5:1 contrast floor (AC-UI-3),
            so the text stays at a muted-but-readable token and the subtitle
            says what happened. */}
        <div
          aria-hidden="true"
          data-testid="avatar"
          className={[
            "border-neutral-border bg-neutral-bg-layout flex size-24 items-center justify-center rounded-full border-2",
            "transition-opacity duration-300",
            dimmed ? "opacity-40" : "opacity-100",
          ].join(" ")}
        >
          <FiUser className="text-neutral-text-secondary text-5xl" />
        </div>

        <div className="text-center">
          {/* Long names truncate on one line (DESIGN.md §4). */}
          <p
            className={[
              "type-h1 truncate",
              dimmed ? "text-neutral-text-secondary" : "text-neutral-text-primary",
            ].join(" ")}
          >
            {callerName}
          </p>
          <p className="type-body-lg text-neutral-text-secondary">
            {dimmed ? "画面已淡出" : "来电"}
          </p>
        </div>

        {/* Decorative call-screen shapes: icons only, so no text contrast is at
            stake when the background dims. */}
        <div
          aria-hidden="true"
          data-testid="call-controls"
          className={[
            "flex gap-lg pt-sm transition-opacity duration-300",
            dimmed ? "opacity-40" : "opacity-100",
          ].join(" ")}
        >
          <span className="border-neutral-border bg-neutral-bg-layout flex size-16 items-center justify-center rounded-full border-2">
            <FiPhoneCall className="text-neutral-text-secondary text-2xl" />
          </span>
          <span className="border-neutral-border bg-neutral-bg-layout flex size-16 items-center justify-center rounded-full border-2">
            <FiPhoneOff className="text-neutral-text-secondary text-2xl" />
          </span>
        </div>
      </div>
    </section>
  );
}
