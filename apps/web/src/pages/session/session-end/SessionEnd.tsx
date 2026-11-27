// Session end — wireframe S5 and the zero-lit variant from S7.
//
// Two constraints shape this screen:
//   * only lit cards are shown; there is no "unfinished" column and no "next
//     time" promise (AC-20/AC-22);
//   * the recap is the last step, and its exit is always reachable (AC-21).

import { FiBatteryCharging, FiWifi } from "react-icons/fi";
import { Banner } from "../../../components/basics/Banner/Banner.tsx";
import { Button } from "../../../components/basics/Button/Button.tsx";
import { EmptySessionState } from "../../../components/business/EmptySessionState/EmptySessionState.tsx";
import { RecapPrompt } from "../../../components/business/RecapPrompt/RecapPrompt.tsx";
import { SessionSummaryGrid } from "../../../components/business/SessionSummaryGrid/SessionSummaryGrid.tsx";
import type { SessionEngineState } from "../../../lib/session-engine-types.ts";
import { recapWord } from "../../../lib/session-selectors.ts";

export interface SessionEndProps {
  state: SessionEngineState;
  recapListening: boolean;
  recapVoiceError: string | null;
  endError: string | null;
  onShowGrid: () => void;
  onShowRecap: () => void;
  onRecapToggle: () => void;
  onRecapEnd: () => void;
  onRestart: () => void;
  onReplay: () => void;
  onRetryEnd: () => void;
}

// The wireframe keeps the phone's status bar on the summary sheets. The desktop
// end screen is a wide recap without it, so the bar is mobile-only.
function MobileStatusBar() {
  return (
    <div aria-hidden="true" className="mx-auto w-full max-w-[390px] px-md xl:hidden">
      <div className="text-neutral-text-primary flex items-center justify-between px-md pt-sm type-body-md">
        <span>9:41</span>
        <span className="flex items-center gap-xs">
          <FiWifi />
          <FiBatteryCharging />
        </span>
      </div>
    </div>
  );
}

export function SessionEnd(props: SessionEndProps) {
  const { state } = props;
  const words = state.litWords;

  if (words.length === 0) {
    return (
      <>
        <MobileStatusBar />
        <div className="mx-auto w-full max-w-[390px] px-md">
          <EmptySessionState
            message="没认准的字，我都记着了。"
            retryLabel="再学一组"
            onRetry={props.onRestart}
          />
        </div>
      </>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[840px] flex-col gap-md px-md">
      <MobileStatusBar />
      {props.endError ? (
        <div className="flex flex-col gap-xs">
          <Banner variant="degraded" message={props.endError} />
          <Button variant="secondary" size="md" onClick={props.onRetryEnd}>
            再试一次
          </Button>
        </div>
      ) : null}

      {state.phase === "recap" ? (
        <div className="mx-auto w-full max-w-[390px]">
          <RecapPrompt
            word={recapWord(state)}
            listening={props.recapListening}
            onToggleListening={props.onRecapToggle}
            onEnd={props.onRecapEnd}
          />
          {props.recapVoiceError ? (
            <div className="mt-sm">
              <Banner variant="degraded" message={props.recapVoiceError} />
            </div>
          ) : null}
        </div>
      ) : null}

      {state.phase === "summary" && state.summaryStep === "intro" ? (
        <section
          aria-label="今天的学习"
          className="border-neutral-border bg-neutral-bg-container mx-auto flex w-full max-w-[390px] flex-col items-center gap-md rounded-md border-2 p-lg text-center"
        >
          <h1 className="type-h1 text-neutral-text-primary">今天的字都在这里了</h1>
          <p className="type-body-lg text-neutral-text-secondary">
            我们一起看看，你今天认得了哪些字。
          </p>
          <Button size="lg" fullWidth onClick={props.onShowGrid}>
            看看吧
          </Button>
        </section>
      ) : null}

      {state.phase === "summary" && state.summaryStep === "grid" ? (
        <section aria-label="今天的全部点亮" className="flex w-full flex-col gap-md">
          <SessionSummaryGrid
            words={words}
            title={`今天认得了 ${words.length} 个字`}
            onReplay={props.onReplay}
          />
          <div className="mx-auto w-full max-w-[390px]">
            <Button size="lg" fullWidth onClick={props.onShowRecap}>
              念一个试试
            </Button>
          </div>
        </section>
      ) : null}

      {state.phase === "done" ? (
        <section aria-label="会话结束" className="flex w-full flex-col gap-md">
          <h1 className="type-h1 text-neutral-text-primary text-center">今天先到这儿</h1>
          <SessionSummaryGrid words={words} title="今天的字" />
        </section>
      ) : null}
    </div>
  );
}
