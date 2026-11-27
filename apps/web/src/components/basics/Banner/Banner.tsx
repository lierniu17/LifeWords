// Basics layer — one status strip at the top of the screen.
//
// The message is also the voice cue: colour alone would leave a screen-reader
// user with no idea why the screen changed (AC-UI-7).

import { FiInfo, FiWifiOff } from "react-icons/fi";

export type BannerVariant = "offline" | "degraded";

export interface BannerProps {
  variant?: BannerVariant;
  message: string;
}

const STYLES: Record<BannerVariant, string> = {
  offline: "bg-status-warning-1 text-status-warning-7",
  degraded: "bg-status-info-1 text-status-info-7",
};

export function Banner({ variant = "offline", message }: BannerProps) {
  const Icon = variant === "offline" ? FiWifiOff : FiInfo;

  return (
    <div
      role="status"
      aria-live="polite"
      data-variant={variant}
      data-voice-cue={message}
      className={["flex min-h-12 w-full items-center gap-xs px-md py-xs", STYLES[variant]].join(
        " ",
      )}
    >
      <Icon aria-hidden="true" className="shrink-0 text-xl" />
      <p className="type-body-md font-semibold">{message}</p>
    </div>
  );
}
