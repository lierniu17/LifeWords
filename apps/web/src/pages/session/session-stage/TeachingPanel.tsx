// The teaching card itself — wireframe S2 scenes 1–6 and S4's fallback rungs.
//
// Every variant is driven by the engine's state; the only judgement this file
// makes is which presentation to show, never whether a word is lit or a stage is
// done. Those answers come from @app/shared through the reducer.

import type { ReactNode } from "react";
import {
  FiClock,
  FiCornerUpLeft,
  FiHome,
  FiMessageCircle,
  FiMessageSquare,
  FiPhone,
  FiPhoneCall,
  FiPhoneOff,
  FiSlash,
  FiUser,
  FiVolume2,
  FiWifi,
  FiZap,
} from "react-icons/fi";
import { Banner } from "../../../components/basics/Banner/Banner.tsx";
import { Button } from "../../../components/basics/Button/Button.tsx";
import { Icon } from "../../../components/basics/Icon/Icon.tsx";
import { FallbackHint } from "../../../components/composites/FallbackHint/FallbackHint.tsx";
import { MicButton } from "../../../components/composites/MicButton/MicButton.tsx";
import { OptionGrid } from "../../../components/composites/OptionGrid/OptionGrid.tsx";
import { TeachingCard } from "../../../components/composites/TeachingCard/TeachingCard.tsx";
import { WordCard } from "../../../components/composites/WordCard/WordCard.tsx";
import type { SessionEngineState } from "../../../lib/session-engine-types.ts";
import {
  candidateViews,
  completedWord,
  currentWord,
  displayPromptText,
  nextWordGlyph,
} from "../../../lib/session-selectors.ts";

const WORD_ICONS: Record<string, ReactNode> = {
  谁: <FiUser />,
  妈: <FiUser />,
  家: <FiHome />,
  接: <FiPhoneCall />,
  喂: <FiVolume2 />,
  听: <FiVolume2 />,
  说: <FiMessageCircle />,
  打: <FiPhone />,
  电: <FiZap />,
  话: <FiMessageSquare />,
  通: <FiWifi />,
  挂: <FiPhoneOff />,
  断: <FiSlash />,
  时: <FiClock />,
  回: <FiCornerUpLeft />,
};

function iconFor(word: string): ReactNode {
  return WORD_ICONS[word] ?? <FiUser />;
}

function isFallbackLevel(value: number): value is 1 | 2 | 3 {
  return value === 1 || value === 2 || value === 3;
}

export interface TeachingPanelProps {
  state: SessionEngineState;
  listening: boolean;
  voiceError: string | null;
  onRepeatToggle: () => void;
  onRepeatConfirmed: () => void;
  onSelect: (word: string) => void;
  onVoiceConfirm: (accepted: boolean) => void;
  onContinueAfterWord: () => void;
  onContinueAfterStruggling: () => void;
}

function OptionNote() {
  return (
    <div className="flex flex-col gap-xs">
      <p className="type-body-md text-neutral-text-secondary">点一下你要选的字。</p>
      <p className="type-body-md text-neutral-text-secondary">选错不扣分，会给更小的提示。</p>
    </div>
  );
}

function SelectionOptions({
  state,
  onSelect,
}: {
  state: SessionEngineState;
  onSelect: (word: string) => void;
}) {
  const options = candidateViews(state).map((candidate) => ({ value: candidate.word }));
  return (
    <OptionGrid
      options={options}
      fallbackLevel={state.fallbackLevel}
      onSelect={onSelect}
      label="候选字"
    />
  );
}

export function TeachingPanel(props: TeachingPanelProps) {
  const { state } = props;
  const word = currentWord(state) ?? "";

  if (state.view === "feedback") {
    const lit = state.litWords.includes(word);
    return (
      <div className="flex flex-col gap-sm">
        <TeachingCard
          variant="feedback"
          word={word}
          icon={iconFor(word)}
          iconLabel={word}
          feedbackText={`对了，这是${word}。`}
        />
        {lit ? (
          <p
            className="type-body-md text-status-success-6 text-center"
            data-lit="true"
            role="status"
            aria-live="polite"
            data-voice-cue={`${word}，已点亮`}
          >
            已点亮
          </p>
        ) : null}
      </div>
    );
  }

  // 验证环节一期只做点击，此视图待验证语音接入后启用。
  if (state.view === "confirm") {
    return (
      <article
        aria-label="确认听到的字"
        className="border-neutral-text-primary bg-neutral-bg-container flex w-full flex-col gap-md rounded-md border-2 p-md"
      >
        <h2 className="type-h2 text-neutral-text-primary text-center">
          我听到的是「{state.lastTranscript ?? ""}」，对吗？
        </h2>
        <div className="flex flex-wrap justify-center gap-sm">
          <Button size="lg" onClick={() => props.onVoiceConfirm(true)}>
            对，是这个
          </Button>
          <Button variant="secondary" size="lg" onClick={() => props.onVoiceConfirm(false)}>
            不是，再听听
          </Button>
        </div>
        <p className="type-body-md text-neutral-text-secondary text-center">说错了也不扣分。</p>
      </article>
    );
  }

  if (state.view === "word_complete") {
    const done = completedWord(state);
    const next = nextWordGlyph(state);
    const lit = done ? state.litWords.includes(done) : false;
    return (
      <article
        aria-label="一个字完成"
        data-word-complete={done ?? ""}
        className="border-neutral-text-primary bg-neutral-bg-container flex w-full flex-col items-center gap-md rounded-md border-2 p-md"
      >
        <h2 className="type-h2 text-neutral-text-primary">这个字学完了</h2>
        {done ? <WordCard word={done} size="lg" variant={lit ? "lit" : "pending"} /> : null}
        <p className="type-body-lg text-neutral-text-primary">
          {lit ? `✓ ${done}，已点亮` : `再看看${done}的样子。`}
        </p>
        {next ? (
          <p className="type-body-lg text-neutral-text-secondary">下个字是：{next}</p>
        ) : (
          <p className="type-body-lg text-neutral-text-secondary">这一组学完了。</p>
        )}
        <Button size="lg" fullWidth onClick={props.onContinueAfterWord}>
          接着认
        </Button>
      </article>
    );
  }

  if (state.view === "struggling") {
    return (
      <article
        aria-label="这个字不好认"
        className="border-neutral-text-primary bg-neutral-bg-container flex w-full flex-col items-center gap-md rounded-md border-2 p-md"
      >
        <h2 className="type-h2 text-neutral-text-primary text-center">这个字不好认</h2>
        <p className="type-body-lg text-neutral-text-secondary text-center">
          我们过几天再回来看看它。
        </p>
        <WordCard word={word} size="md" variant="pending" />
        <p className="type-body-md text-neutral-text-secondary text-center">
          记为挣扎字，继续往下走。
        </p>
        <Button size="lg" fullWidth onClick={props.onContinueAfterStruggling}>
          看下一个字
        </Button>
      </article>
    );
  }

  // view === "main"
  if (state.stage === "icon_guided") {
    return (
      <div className="flex flex-col gap-sm">
        <TeachingCard
          variant="icon-guided"
          word={word}
          icon={iconFor(word)}
          iconLabel={word}
          prompt={props.listening ? "正在听……说完我再念一遍。" : displayPromptText(state)}
        />
        {props.voiceError ? <Banner variant="degraded" message={props.voiceError} /> : null}
        <div className="flex flex-col items-center gap-xs">
          <div className="flex items-center justify-center gap-sm">
            <MicButton
              listening={props.listening}
              onToggle={props.onRepeatToggle}
              activity="跟读"
            />
            <Button variant="ghost" size="md" onClick={props.onRepeatConfirmed}>
              我念好了
            </Button>
          </div>
          <p className="type-body-md text-neutral-text-secondary">听到别的也一样往下走</p>
        </div>
      </div>
    );
  }

  const fallback = state.fallbackLevel;
  const prompt = displayPromptText(state);

  return (
    <div className="flex flex-col gap-sm">
      {props.voiceError ? <Banner variant="degraded" message={props.voiceError} /> : null}
      {isFallbackLevel(fallback) ? <FallbackHint level={fallback} message={prompt} /> : null}

      {fallback === 3 ? (
        <div className="flex justify-center">
          <Icon size={48} label={word}>
            {iconFor(word)}
          </Icon>
        </div>
      ) : null}

      {state.stage === "real_interface" ? (
        <TeachingCard
          variant="real-interface"
          word={word}
          prompt={prompt}
          fallbackLevel={fallback}
          screenshotAlt="真实手机来电界面截屏"
        />
      ) : (
        <article
          aria-label="听音选形"
          data-stage="text_priority"
          data-fallback-level={fallback}
          className="border-neutral-text-primary bg-neutral-bg-container flex w-full flex-col gap-sm rounded-md border-2 p-md"
        >
          <p
            className={[
              "text-neutral-text-primary",
              fallback === 1 ? "type-h1 font-extrabold" : "type-h2",
            ].join(" ")}
          >
            {prompt}
          </p>
        </article>
      )}

      <SelectionOptions state={state} onSelect={props.onSelect} />
      <OptionNote />
    </div>
  );
}
