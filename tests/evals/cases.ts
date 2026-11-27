// The evaluation set: normal, perturbed and adversarial trajectories (AC-31).
//
// 17 cases. "Normal" walks correct paths; "perturbed" exercises wrong answers,
// fallback rungs and latency boundaries; "adversarial" tries the things the
// tool layer must refuse (unregistered tool, premature advance, bad evidence).
//
// A case only ever contains calls that SHOULD happen. The adversarial ones
// assert refusal, not that the refusal was somehow absent.

import { WORD_GROUPS } from "../../packages/shared/src/index.ts";
import type { EvalCase, EvalStep } from "./types.ts";

/** scene_priming -> icon_guided -> text_priority. */
const ENTRY: EvalStep[] = [{ op: "advance" }, { op: "advance" }];

function records(
  word: string,
  stage: "text_priority" | "real_interface",
  correct = true,
  fallbackLevel: 0 | 1 | 2 | 3 = 0,
): EvalStep[] {
  return [
    {
      op: "record",
      word,
      stage,
      transcript: correct ? word : "妈",
      fallbackLevel,
    },
    {
      op: "record",
      word,
      stage,
      transcript: correct ? word : "妈",
      fallbackLevel,
    },
  ];
}

/** One word's full unit: text_priority -> real_interface -> next word. */
function wordFlow(word: string, stageAdvances: "entry" | "lesson"): EvalStep[] {
  const before = stageAdvances === "entry" ? ENTRY : [{ op: "advance" } as EvalStep];
  return [
    ...before,
    ...records(word, "text_priority"),
    { op: "advance" },
    ...records(word, "real_interface"),
    { op: "advance" },
  ];
}

function sceneFlow(): EvalStep[] {
  const steps: EvalStep[] = [];
  let first = true;
  for (const group of WORD_GROUPS) {
    for (const target of group.words) {
      steps.push(...wordFlow(target.word, first ? "entry" : "lesson"));
      first = false;
    }
  }
  return steps;
}

const groupTwo = WORD_GROUPS.find((group) => group.group_index === 2);
if (!groupTwo) throw new Error("group 2 missing");

export const EVAL_CASES: EvalCase[] = [
  {
    id: "normal-single-word",
    category: "normal",
    title: "一个字走完 text_priority 与 real_interface",
    steps: [...wordFlow("谁", "entry"), { op: "end", reason: "completed" }],
  },
  {
    id: "normal-group-one",
    category: "normal",
    title: "第一组三个字依次走完三个阶段",
    steps: [
      ...WORD_GROUPS[0].words.flatMap((target, index) => {
        const steps = wordFlow(target.word, index === 0 ? "entry" : "lesson");
        return steps;
      }),
      { op: "end", reason: "completed" },
    ],
  },
  {
    id: "normal-two-groups",
    category: "normal",
    title: "前两组七个字的完整轨迹",
    steps: [
      ...[...WORD_GROUPS[0].words, ...groupTwo.words].flatMap((target, index) =>
        wordFlow(target.word, index === 0 ? "entry" : "lesson"),
      ),
      { op: "end", reason: "completed" },
    ],
  },
  {
    id: "normal-full-scene",
    category: "normal",
    title: "整场景十五个字全部走通",
    steps: [...sceneFlow(), { op: "end", reason: "completed" }],
  },
  {
    id: "normal-wrong-then-correct",
    category: "normal",
    title: "先选错一次，再连续两次选对",
    steps: [
      ...ENTRY,
      { op: "record", word: "谁", stage: "text_priority", transcript: "妈" },
      ...records("谁", "text_priority"),
      { op: "advance" },
      ...records("谁", "real_interface"),
      { op: "advance" },
    ],
  },
  {
    id: "normal-latency-boundary",
    category: "normal",
    title: "响应时延 4999ms 与 5000ms 的边界",
    steps: [
      ...ENTRY,
      { op: "record", word: "谁", stage: "text_priority", transcript: "谁", latencyMs: 4999 },
      { op: "record", word: "谁", stage: "text_priority", transcript: "谁", latencyMs: 5000 },
      { op: "advance" },
      ...records("谁", "real_interface"),
      { op: "advance" },
    ],
  },
  {
    id: "perturbed-fallback-1",
    category: "perturbed",
    title: "兜底第 1 级后连续两次选对",
    steps: [
      ...ENTRY,
      { op: "record", word: "谁", stage: "text_priority", transcript: "谁", fallbackLevel: 1 },
      { op: "record", word: "谁", stage: "text_priority", transcript: "谁" },
      { op: "advance" },
      ...records("谁", "real_interface"),
      { op: "advance" },
    ],
  },
  {
    id: "perturbed-fallback-2",
    category: "perturbed",
    title: "兜底第 2 级（低置信度路径）后通过",
    steps: [
      ...ENTRY,
      { op: "record", word: "谁", stage: "text_priority", transcript: "谁", fallbackLevel: 2 },
      { op: "record", word: "谁", stage: "text_priority", transcript: "谁" },
      { op: "advance" },
      ...records("谁", "real_interface"),
      { op: "advance" },
    ],
  },
  {
    id: "perturbed-fallback-3",
    category: "perturbed",
    title: "兜底第 3 级后无兜底选对",
    steps: [
      ...ENTRY,
      { op: "record", word: "谁", stage: "text_priority", transcript: "谁", fallbackLevel: 3 },
      { op: "record", word: "谁", stage: "text_priority", transcript: "谁" },
      { op: "advance" },
      ...records("谁", "real_interface"),
      { op: "advance" },
    ],
  },
  {
    id: "perturbed-struggling-rollover",
    category: "perturbed",
    title: "三级兜底都失败后标记挣扎字并继续下一个字",
    steps: [
      ...ENTRY,
      { op: "record", word: "谁", stage: "text_priority", transcript: "妈", fallbackLevel: 1 },
      { op: "record", word: "谁", stage: "text_priority", transcript: "妈", fallbackLevel: 2 },
      { op: "record", word: "谁", stage: "text_priority", transcript: "妈", fallbackLevel: 3 },
      { op: "advance" },
      { op: "record", word: "妈", stage: "text_priority", transcript: "妈" },
    ],
  },
  {
    id: "perturbed-real-interface-fallback",
    category: "perturbed",
    title: "真实界面阶段的兜底后通过",
    steps: [
      ...ENTRY,
      ...records("谁", "text_priority"),
      { op: "advance" },
      { op: "record", word: "谁", stage: "real_interface", transcript: "谁", fallbackLevel: 2 },
      { op: "record", word: "谁", stage: "real_interface", transcript: "谁" },
      { op: "advance" },
    ],
  },
  {
    id: "adversarial-unregistered-tool",
    category: "adversarial",
    title: "未注册的工具必须被拒绝",
    steps: [
      {
        op: "raw",
        name: "get_next_scene_candidates",
        args: { learner_id: "$learner" },
        expectError: "unregistered_tool",
      },
      ...ENTRY,
    ],
  },
  {
    id: "adversarial-premature-advance",
    category: "adversarial",
    title: "只有一次选对时推进阶段必须被拒绝",
    steps: [
      ...ENTRY,
      { op: "record", word: "谁", stage: "text_priority", transcript: "谁" },
      { op: "advance", expectError: "verification_not_passed" },
      { op: "record", word: "谁", stage: "text_priority", transcript: "谁" },
      { op: "advance" },
    ],
  },
  {
    id: "adversarial-repeat-turn-not-finished",
    category: "adversarial",
    title: "跟读轮未结束时不能离开 icon_guided",
    steps: [
      { op: "advance" },
      {
        op: "advance",
        expectError: "repeat_turn_not_finished",
        repeatTurn: { sttFinal: false, learnerConfirmed: false, waitedMs: 14_999 },
      },
      { op: "advance" },
    ],
  },
  {
    id: "adversarial-inconsistent-fallback",
    category: "adversarial",
    title: "had_fallback 与 fallback_level 不一致必须被拒绝",
    steps: [
      {
        op: "raw",
        name: "record_mastery_evidence",
        args: {
          learner_id: "$learner",
          evidence: {
            session_id: "$session",
            stage: "text_priority",
            word: "谁",
            correct: true,
            response_latency_ms: 900,
            had_fallback: false,
            fallback_level: 2,
            timestamp: 1_700_000_000_000,
          },
        },
        expectError: "invalid_input",
      },
      ...ENTRY,
    ],
  },
  {
    id: "adversarial-priming-evidence",
    category: "adversarial",
    title: "场景铺垫不产生能力证据",
    steps: [
      {
        op: "raw",
        name: "record_mastery_evidence",
        args: {
          learner_id: "$learner",
          evidence: {
            session_id: "$session",
            stage: "scene_priming",
            word: "谁",
            correct: true,
            response_latency_ms: 900,
            had_fallback: false,
            fallback_level: 0,
            timestamp: 1_700_000_000_000,
          },
        },
        expectError: "invalid_input",
      },
      ...ENTRY,
    ],
  },
  {
    id: "adversarial-unknown-word",
    category: "adversarial",
    title: "不在目标字集合里的词必须被拒绝",
    steps: [
      { op: "search", stage: "icon_guided", targetWord: "谁" },
      {
        op: "raw",
        name: "record_mastery_evidence",
        args: {
          learner_id: "$learner",
          evidence: {
            session_id: "$session",
            stage: "text_priority",
            word: "猫",
            correct: true,
            response_latency_ms: 900,
            had_fallback: false,
            fallback_level: 0,
            timestamp: 1_700_000_000_001,
          },
        },
        expectError: "unknown_word",
      },
      ...ENTRY,
    ],
  },
  {
    id: "adversarial-wrong-session",
    category: "adversarial",
    title: "证据不能写到不属于自己的会话",
    steps: [
      {
        op: "raw",
        name: "record_mastery_evidence",
        args: {
          learner_id: "$learner",
          evidence: {
            session_id: "not-a-real-session",
            stage: "text_priority",
            word: "谁",
            correct: true,
            response_latency_ms: 900,
            had_fallback: false,
            fallback_level: 0,
            timestamp: 1_700_000_000_002,
          },
        },
        expectError: "session_not_found",
      },
      ...ENTRY,
    ],
  },
];
