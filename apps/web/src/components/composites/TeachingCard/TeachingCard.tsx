// Composites layer — the one card floating over the call background.
//
// It knows the four presentation shapes from DESIGN.md plus the feedback
// shape. The differences are structural, not just copy: the icon is present or
// weakened, the word is boxed or bare, the real-interface variant uses an
// image slot (AC-7, AC-8, AC-UI-8).

import type { ReactNode } from "react";
import { FiSmartphone, FiVolume2 } from "react-icons/fi";
import { Button } from "../../basics/Button/Button.tsx";
import { Icon } from "../../basics/Icon/Icon.tsx";

export type TeachingCardVariant =
  | "scene-priming"
  | "icon-guided"
  | "text-priority"
  | "real-interface"
  | "feedback";

export type TeachingFallbackLevel = 0 | 1 | 2 | 3;

export interface TeachingCardProps {
  variant?: TeachingCardVariant;
  /** The target glyph. Empty for scene priming, which teaches no word. */
  word?: string;
  /** A react-icons element used as the meaning anchor. */
  icon?: ReactNode;
  /** Spoken meaning for the icon, e.g. "电话". */
  iconLabel?: string;
  /** Highlights the audio cue while a line is playing. */
  audioPlaying?: boolean;
  /** Spoken line, e.g. "接。". */
  audioText?: string;
  prompt?: string;
  /** Real-device screenshot. Required for AC-8 in production; a placeholder
   * slot is shown when absent so generation is detected, not hidden. */
  screenshotSrc?: string;
  screenshotAlt?: string;
  fallbackLevel?: TeachingFallbackLevel;
  feedbackText?: string;
  onReplay?: () => void;
  className?: string;
}

const BORDERS: Record<TeachingCardVariant, string> = {
  "scene-priming": "border-neutral-text-primary",
  "icon-guided": "border-neutral-text-primary",
  "text-priority": "border-neutral-text-primary",
  "real-interface": "border-neutral-text-primary",
  feedback: "border-status-success-6",
};

function audioCue(playing: boolean, text?: string): string {
  if (!playing) return "听一听";
  return text ?? "正在播放";
}

function AudioChip({ playing, text }: { playing: boolean; text?: string }) {
  return (
    <span
      data-testid="audio-cue"
      data-audio-playing={playing}
      className={[
        "type-body-md inline-flex items-center gap-xs rounded-full border-2 px-sm py-xs",
        playing
          ? "border-neutral-text-primary bg-neutral-bg-layout ring-4 ring-neutral-divider"
          : "border-neutral-border text-neutral-text-secondary",
      ].join(" ")}
    >
      <FiVolume2 aria-hidden="true" className="text-xl" />
      {audioCue(playing, text)}
    </span>
  );
}

function Glyph({
  icon,
  label,
  weakened,
  returned,
}: {
  icon?: ReactNode;
  label: string;
  weakened?: boolean;
  returned?: boolean;
}) {
  if (!icon) return null;

  return (
    <span
      data-icon-weakened={weakened && !returned ? "true" : "false"}
      data-icon-returned={returned ? "true" : "false"}
      className={weakened && !returned ? "opacity-40" : "opacity-100"}
    >
      <Icon size={returned ? 48 : weakened ? 32 : 48} label={label}>
        {icon}
      </Icon>
    </span>
  );
}

export function TeachingCard({
  variant = "icon-guided",
  word,
  icon,
  iconLabel,
  audioPlaying = false,
  audioText,
  prompt,
  screenshotSrc,
  screenshotAlt = "真实手机来电界面截屏",
  fallbackLevel = 0,
  feedbackText,
  onReplay,
  className,
}: TeachingCardProps) {
  const levelPrefix = fallbackLevel > 0 ? `第 ${fallbackLevel} 级提示。` : "";
  const label = iconLabel ?? word ?? "场景图标";

  const cue = (() => {
    switch (variant) {
      case "scene-priming":
        return `${levelPrefix}${audioText ?? prompt ?? "这是有人打电话给你。"}`;
      case "real-interface":
        return `${levelPrefix}真实手机界面，找一找：${word ?? ""}`;
      case "feedback":
        return feedbackText ?? "选对了";
      default:
        return `${levelPrefix}目标字：${word ?? ""}`;
    }
  })();

  const wordScale =
    fallbackLevel === 1 ? "scale-110" : variant === "text-priority" ? "scale-105" : "scale-100";

  const wordClass = [
    "type-display inline-block transition-transform duration-200",
    variant === "icon-guided"
      ? "rounded-sm border-2 border-neutral-text-primary bg-neutral-bg-layout px-sm"
      : "",
    variant === "text-priority" ? "tracking-wide" : "",
    variant === "feedback" ? "text-status-success-6" : "",
    fallbackLevel === 1 ? "font-extrabold" : "",
    wordScale,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <article
      aria-label={variant === "scene-priming" ? "场景铺垫" : `教学卡片：${word ?? variant}`}
      data-variant={variant}
      data-fallback-level={fallbackLevel}
      data-voice-cue={cue}
      className={[
        "relative rounded-md border-2 bg-neutral-bg-container p-md",
        BORDERS[variant],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <p className="sr-only" role="status" aria-live="polite" data-voice-cue={cue}>
        {cue}
      </p>

      {variant === "scene-priming" ? (
        <div className="flex flex-col items-center gap-md">
          {/* The call background is already the picture in the priming scene.
              An extra empty visual slot would only push the primary action off
              a 390×844 screen, so it appears only when there is something to
              put in it. */}
          {screenshotSrc || icon ? (
            <div
              data-testid="priming-visual"
              className="border-neutral-divider bg-neutral-bg-layout flex min-h-48 w-full items-center justify-center overflow-hidden rounded-sm border-2"
            >
              {screenshotSrc ? (
                <img src={screenshotSrc} alt={screenshotAlt} className="block w-full" />
              ) : (
                <Glyph icon={icon} label={label} />
              )}
            </div>
          ) : null}
          <p className="type-body-lg text-neutral-text-primary text-center">
            {prompt ?? "这是有人打电话给你。"}
          </p>
          <AudioChip playing={audioPlaying} text={audioText} />
          {onReplay ? (
            <Button variant="ghost" size="md" onClick={onReplay} icon={<FiVolume2 />}>
              再听一遍
            </Button>
          ) : null}
        </div>
      ) : null}

      {variant === "icon-guided" || variant === "text-priority" ? (
        <div className="flex flex-col items-center gap-sm">
          <Glyph
            icon={icon}
            label={label}
            weakened={variant === "text-priority"}
            returned={fallbackLevel === 3}
          />
          {word ? (
            <span data-testid="target-word" className={wordClass}>
              {word}
            </span>
          ) : null}
          {/* The chip is a playing indicator here, not a permanent row: the
              prompt already names the line, and a permanent pill pushes the
              microphone below a 390×844 fold. */}
          {audioPlaying || audioText ? <AudioChip playing={audioPlaying} text={audioText} /> : null}
          {prompt ? (
            <p className="type-body-lg text-neutral-text-secondary text-center">{prompt}</p>
          ) : null}
          {onReplay ? (
            <Button variant="ghost" size="md" onClick={onReplay} icon={<FiVolume2 />}>
              再听一遍
            </Button>
          ) : null}
        </div>
      ) : null}

      {variant === "real-interface" ? (
        <div className="flex flex-col gap-sm">
          <div
            data-testid="real-interface"
            data-asset-type={screenshotSrc ? "ui_screenshot" : "ui_screenshot-placeholder"}
            className="border-neutral-border relative overflow-hidden rounded-sm border-2"
          >
            {screenshotSrc ? (
              <img src={screenshotSrc} alt={screenshotAlt} className="block w-full" />
            ) : (
              // No screenshot yet (PRD 14: asset source open). The slot stays a
              // visibly empty phone, never a generated interface (AC-8), and
              // never developer copy a learner would take for an instruction.
              <div className="bg-neutral-bg-layout text-neutral-text-secondary flex h-32 items-center justify-center">
                <FiSmartphone aria-hidden="true" className="text-6xl opacity-40" />
              </div>
            )}
            {/* The highlight belongs ON a real screenshot (AC-8). On the
                placeholder it would both cover the placeholder copy and hand
                the target glyph to the learner before they listen (AC-10). */}
            {screenshotSrc && word ? (
              <span
                data-testid="target-highlight"
                className="type-h1 border-neutral-text-primary bg-neutral-bg-container absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 px-sm"
              >
                {word}
              </span>
            ) : null}
          </div>
          <p className="type-body-lg text-neutral-text-primary">
            {prompt ?? "在真机的屏幕里，找一找它。"}
          </p>
        </div>
      ) : null}

      {variant === "feedback" ? (
        <div className="flex flex-col items-center gap-sm">
          {icon ? <Glyph icon={icon} label={label} /> : null}
          {word ? (
            <span data-testid="target-word" className={wordClass}>
              {word}
            </span>
          ) : null}
          <p className="type-body-lg text-status-success-6" data-feedback="correct">
            {feedbackText ?? "对了，就是这样。"}
          </p>
        </div>
      ) : null}
    </article>
  );
}
