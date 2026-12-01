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
  // The dimmed state is announced (AC-UI-7) but not printed: "画面已淡出"
  // describes the UI to a developer and means nothing to a learner.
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

      {dimmed ? (
        // Compact row while a card has focus: the scene stays on screen (caller
        // and "来电"), but the large avatar and call shapes give their height
        // to the answer tiles, which must fit a 390×844 screen without
        // scrolling. The bottom padding is what the floating card overlaps.
        <div className="flex items-center gap-sm px-lg pb-xxl pt-sm">
          <div
            aria-hidden="true"
            data-testid="avatar"
            className="border-neutral-border bg-neutral-bg-layout flex size-12 shrink-0 items-center justify-center rounded-full border-2 opacity-40"
          >
            <FiUser className="text-neutral-text-secondary text-2xl" />
          </div>
          <div className="min-w-0">
            <p className="type-h2 text-neutral-text-secondary truncate">{callerName}</p>
            <p className="type-body-md text-neutral-text-secondary">来电</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-md px-lg pb-xl pt-md">
          <div
            aria-hidden="true"
            data-testid="avatar"
            className="border-neutral-border bg-neutral-bg-layout flex size-24 items-center justify-center rounded-full border-2"
          >
            <FiUser className="text-neutral-text-secondary text-5xl" />
          </div>

          <div className="text-center">
            {/* Long names truncate on one line (DESIGN.md §4). */}
            <p className="type-h1 text-neutral-text-primary truncate">{callerName}</p>
            <p className="type-body-lg text-neutral-text-secondary">来电</p>
          </div>

          {/* Decorative call-screen shapes, hidden from assistive tech. */}
          <div aria-hidden="true" data-testid="call-controls" className="flex gap-lg pt-sm">
            <span className="border-neutral-border bg-neutral-bg-layout flex size-16 items-center justify-center rounded-full border-2">
              <FiPhoneCall className="text-neutral-text-secondary text-2xl" />
            </span>
            <span className="border-neutral-border bg-neutral-bg-layout flex size-16 items-center justify-center rounded-full border-2">
              <FiPhoneOff className="text-neutral-text-secondary text-2xl" />
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
