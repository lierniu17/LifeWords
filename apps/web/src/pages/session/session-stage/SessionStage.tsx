// The session's seven wireframe scenes, assembled.
//
// Mobile is the product: one phone-width column with the call screen as layer
// three and the teaching card floating on it. At 1280+ the same state becomes
// the wireframe's three-column desktop layout (call screen | card | today's lit
// rail). No second set of components: the breakpoint only rearranges them.
//
// Progression is automatic. This component only renders the retained icon
// controls: the fatigue exit (bottom-right), the manual "我自己来" fallback
// (bottom-left, shown when the mic is unavailable), and the static brake
// indicator ("好，我等你") — never a countdown.

import type { GroupIndex } from "@app/shared";
import type { ReactNode } from "react";
import { FiCoffee, FiPauseCircle, FiPlay } from "react-icons/fi";
import { GroupEndCelebration } from "../../../components/business/GroupEndCelebration/GroupEndCelebration.tsx";
import { GroupIntro } from "../../../components/business/GroupIntro/GroupIntro.tsx";
import { ResumeCard } from "../../../components/business/ResumeCard/ResumeCard.tsx";
import { SceneBackground } from "../../../components/composites/SceneBackground/SceneBackground.tsx";
import { TeachingCard } from "../../../components/composites/TeachingCard/TeachingCard.tsx";
import type { SessionEngineState } from "../../../lib/session-engine-types.ts";
import { groupWordList, litWordsInGroup } from "../../../lib/session-selectors.ts";
import { GroupProgress, LitStrip } from "../progress-panel/ProgressPanel.tsx";
import { TeachingPanel } from "./TeachingPanel.tsx";

const GROUP_DESCRIPTIONS: Record<GroupIndex, string> = {
  1: "屏幕亮了，有人叫你 —— 先认这三个字。",
  2: "接起来，说句话 —— 四个字都在这一屏。",
  3: "电话里的事 —— 打、电、话、通。",
  4: "说完了，挂掉 —— 挂、断、时、回。",
};

function backgroundDimmed(state: SessionEngineState): boolean {
  if (state.phase === "group_complete") return true;
  if (state.phase !== "teaching") return false;
  return state.stage !== "icon_guided" || state.view !== "main";
}

export interface SessionStageProps {
  state: SessionEngineState;
  /** Appended when the scene-familiarity probe answers "not familiar". */
  primingNotice?: string | null;
  /** Static brake state; no countdown, no numbers. */
  brakeNotice?: string | null;
  /** The mic is unavailable: show the manual "我自己来" control. */
  showManualAdvance?: boolean;
  listening: boolean;
  voiceError: string | null;
  audioPlaying: boolean;
  onManualAdvance: () => void;
  onRepeatToggle: () => void;
  onSelect: (word: string) => void;
  onVoiceConfirm: (accepted: boolean) => void;
  onContinueAfterGroup: () => void;
  onResume: () => void;
  onFatigue: () => void;
}

function IconButton({
  label,
  onClick,
  children,
  className,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  className: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-variant="icon"
      onClick={onClick}
      className={[
        "inline-flex size-16 items-center justify-center rounded-full border-2",
        "transition-transform duration-200 active:scale-[0.98]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-6",
        className,
      ].join(" ")}
    >
      {children}
    </button>
  );
}

export function SessionStage(props: SessionStageProps) {
  const { state } = props;
  const showProgress =
    state.phase === "group_intro" || state.phase === "teaching" || state.phase === "group_complete";

  const card = (() => {
    if (state.phase === "resume") {
      return (
        <ResumeCard
          groupIndex={state.groupIndex}
          words={groupWordList(state.groupIndex)}
          onResume={props.onResume}
        />
      );
    }

    if (state.phase === "priming") {
      return (
        <div className="flex flex-col gap-sm">
          <TeachingCard
            variant="scene-priming"
            audioPlaying={props.audioPlaying}
            prompt="这是有人打电话给你。「您平时自己打电话吗？」说是 / 不是都可以，不影响后面。"
          />
          {props.primingNotice ? (
            <p
              data-testid="priming-unfamiliar-note"
              className="type-body-lg text-neutral-text-primary text-center"
            >
              {props.primingNotice}
            </p>
          ) : null}
        </div>
      );
    }

    if (state.phase === "group_intro") {
      return (
        <GroupIntro
          groupIndex={state.groupIndex}
          words={groupWordList(state.groupIndex)}
          description={GROUP_DESCRIPTIONS[state.groupIndex]}
        />
      );
    }

    if (state.phase === "group_complete") {
      return (
        <GroupEndCelebration
          groupIndex={state.groupIndex}
          words={litWordsInGroup(state)}
          autoAdvanceMs={2000}
          externalTimer
          onContinue={props.onContinueAfterGroup}
        />
      );
    }

    if (state.phase === "teaching") {
      return (
        <TeachingPanel
          state={state}
          listening={props.listening}
          voiceError={props.voiceError}
          onRepeatToggle={props.onRepeatToggle}
          onSelect={props.onSelect}
          onVoiceConfirm={props.onVoiceConfirm}
        />
      );
    }

    return null;
  })();

  return (
    <div className="mx-auto grid w-full max-w-[1200px] grid-cols-1 gap-md px-md xl:grid-cols-[minmax(320px,390px)_minmax(0,1fr)_180px] xl:items-start xl:gap-lg">
      <div className="mx-auto w-full max-w-[390px]">
        <SceneBackground
          variant={backgroundDimmed(state) ? "dimmed" : "active"}
          headerSlot={showProgress ? <GroupProgress state={state} /> : null}
        />
      </div>

      <div className="-mt-xxl mx-auto flex w-full max-w-[390px] min-w-0 flex-col gap-sm xl:mt-0 xl:max-w-none">
        {card}

        {props.brakeNotice ? (
          <p
            data-testid="brake-notice"
            role="status"
            className="type-body-lg text-neutral-text-primary flex items-center justify-center gap-xs text-center"
          >
            <FiPauseCircle aria-hidden="true" />
            {props.brakeNotice}
          </p>
        ) : null}

        {props.showManualAdvance ? (
          <div className="fixed bottom-md left-md z-30">
            <IconButton
              label="我自己来"
              onClick={props.onManualAdvance}
              className="border-neutral-text-primary bg-neutral-bg-container text-neutral-text-primary"
            >
              <FiPlay aria-hidden="true" className="text-2xl" />
            </IconButton>
          </div>
        ) : null}

        {state.phase === "teaching" || state.phase === "group_intro" ? (
          <div className="fixed right-md bottom-md z-30">
            <IconButton
              label="累了，先到这"
              onClick={props.onFatigue}
              className="border-neutral-text-primary bg-neutral-bg-container text-neutral-text-primary"
            >
              <FiCoffee aria-hidden="true" className="text-2xl" />
            </IconButton>
          </div>
        ) : null}
      </div>

      <div className="hidden xl:block">
        <LitStrip state={state} />
      </div>
    </div>
  );
}
