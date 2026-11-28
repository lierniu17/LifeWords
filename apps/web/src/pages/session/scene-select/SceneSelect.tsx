// Scene select — wireframe S1, screen 1.
//
// Presentational only: every piece of state (loading, the start-session error,
// the microphone) arrives as a prop. The card and the mic feed the same onSelect
// callback, so tapping and speaking cannot diverge (AC-2).

import { FiBatteryCharging, FiPhoneCall, FiWifi } from "react-icons/fi";
import { Banner } from "../../../components/basics/Banner/Banner.tsx";
import { Button } from "../../../components/basics/Button/Button.tsx";
import { ScenePickerCard } from "../../../components/business/ScenePickerCard/ScenePickerCard.tsx";
import { MicButton } from "../../../components/composites/MicButton/MicButton.tsx";

export interface SceneSelectProps {
  starting?: boolean;
  error?: string | null;
  voiceError?: string | null;
  /** Shown while the one-time microphone permission request is in flight. */
  micNote?: string | null;
  listening?: boolean;
  onSelect: () => void;
  onVoiceToggle: () => void;
  onRetry?: () => void;
}

export function SceneSelect({
  starting = false,
  error = null,
  voiceError = null,
  micNote = null,
  listening = false,
  onSelect,
  onVoiceToggle,
  onRetry,
}: SceneSelectProps) {
  return (
    <div className="mx-auto w-full max-w-[390px] px-md">
      <section
        aria-label="今天学什么"
        className="border-neutral-border bg-neutral-bg-container w-full overflow-hidden rounded-lg border-2"
      >
        <div
          aria-hidden="true"
          className="text-neutral-text-primary flex items-center justify-between px-md pt-sm type-body-md"
        >
          <span>9:41</span>
          <span className="flex items-center gap-xs">
            <FiWifi aria-hidden="true" />
            <FiBatteryCharging aria-hidden="true" />
          </span>
        </div>

        <div className="flex flex-col gap-md px-md pb-lg pt-md">
          <h1 className="type-h2 text-neutral-text-primary text-center">今天学什么？</h1>

          {micNote ? (
            <div data-testid="mic-permission-note">
              <Banner variant="degraded" message={micNote} />
            </div>
          ) : null}

          {error ? <Banner variant="degraded" message={error} /> : null}
          {voiceError ? <Banner variant="degraded" message={voiceError} /> : null}

          <ScenePickerCard
            title="打电话"
            description="有人打来，怎么接"
            meta="20 分钟，认 15 个字"
            icon={<FiPhoneCall />}
            iconLabel="电话"
            variant={starting ? "loading" : "idle"}
            disabled={starting}
            onSelect={onSelect}
          />

          <p className="type-body-md text-neutral-text-secondary text-center">
            「点一下，或者直接说『打电话』。」
          </p>

          <div className="flex flex-col items-center gap-xs">
            <MicButton
              listening={listening}
              disabled={starting}
              activity="说场景名"
              onToggle={onVoiceToggle}
            />
            <p className="type-body-md text-neutral-text-secondary">说「打电话」</p>
          </div>

          {error && onRetry ? (
            <Button variant="secondary" size="md" fullWidth onClick={onRetry}>
              再试一次
            </Button>
          ) : null}
        </div>
      </section>
    </div>
  );
}
