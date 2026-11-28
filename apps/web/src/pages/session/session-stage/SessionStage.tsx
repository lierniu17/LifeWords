// The session's seven wireframe scenes, assembled.
//
// Mobile is the product: one phone-width column with the call screen as layer
// three and the teaching card floating on it. At 1280+ the same state becomes
// the wireframe's three-column desktop layout (call screen | card | today's lit
// rail). No second set of components: the breakpoint only rearranges them.

import type { GroupIndex } from "@app/shared";
import { Button } from "../../../components/basics/Button/Button.tsx";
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
  primingReady: boolean;
  /** Appended when the scene-familiarity probe answers "not familiar". */
  primingNotice?: string | null;
  listening: boolean;
  voiceError: string | null;
  audioPlaying: boolean;
  onStartPriming: () => void;
  onStartGroup: () => void;
  onRepeatToggle: () => void;
  onRepeatConfirmed: () => void;
  onSelect: (word: string) => void;
  onVoiceConfirm: (accepted: boolean) => void;
  onContinueAfterWord: () => void;
  onContinueAfterStruggling: () => void;
  onContinueAfterGroup: () => void;
  onResume: () => void;
  onFatigue: () => void;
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
          <Button size="lg" fullWidth disabled={!props.primingReady} onClick={props.onStartPriming}>
            准备好了
          </Button>
        </div>
      );
    }

    if (state.phase === "group_intro") {
      return (
        <GroupIntro
          groupIndex={state.groupIndex}
          words={groupWordList(state.groupIndex)}
          description={GROUP_DESCRIPTIONS[state.groupIndex]}
          onStart={props.onStartGroup}
        />
      );
    }

    if (state.phase === "group_complete") {
      return (
        <GroupEndCelebration
          groupIndex={state.groupIndex}
          words={litWordsInGroup(state)}
          autoAdvanceMs={2000}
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
          onRepeatConfirmed={props.onRepeatConfirmed}
          onSelect={props.onSelect}
          onVoiceConfirm={props.onVoiceConfirm}
          onContinueAfterWord={props.onContinueAfterWord}
          onContinueAfterStruggling={props.onContinueAfterStruggling}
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

        {state.phase === "teaching" || state.phase === "group_intro" ? (
          <div className="flex justify-center">
            <Button variant="ghost" size="md" onClick={props.onFatigue}>
              累了，先到这
            </Button>
          </div>
        ) : null}
      </div>

      <div className="hidden xl:block">
        <LitStrip state={state} />
      </div>
    </div>
  );
}
