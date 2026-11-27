// Service layer — the phase-1 asset catalog and its structured search.
//
// PRD 2.3 allows Asset records to be static JSON in phase 1, and PRD 4.2 says
// search is structured field filtering, not vector retrieval. This module is
// therefore the whole "asset store": no table, no embeddings, no provider.
//
// Stage membership is expressed as a semantic tag so the search stays a pure
// filter. Adding a real catalog later replaces this file, not the tool.

import { type Asset, PHONE_CALL_SCENE_ID, TARGET_WORDS, type TeachingStage } from "@app/shared";

const STAGE_TAGS: Record<Exclude<TeachingStage, "scene_priming">, string[]> = {
  icon_guided: ["icon_guided"],
  text_priority: ["text_priority"],
  real_interface: ["real_interface"],
};

export const SCENE_PRIMING_ASSETS: Asset[] = [
  {
    asset_id: "asset_image_scene_phone_call_incoming",
    asset_type: "image",
    content_ref: "/assets/scenes/phone_call_incoming.png",
    semantic_tags: ["scene", "priming", "phone_call", "scene_priming"],
    text_anchor: PHONE_CALL_SCENE_ID,
  },
  {
    asset_id: "asset_audio_scene_phone_call_incoming",
    asset_type: "audio_sentence",
    content_ref: "/assets/scenes/phone_call_incoming_intro.mp3",
    semantic_tags: ["scene", "audio", "scene_priming"],
    text_anchor: PHONE_CALL_SCENE_ID,
  },
];

/** Word-bound assets, derived from the same content definition as the units. */
export const WORD_ASSETS: Asset[] = TARGET_WORDS.flatMap((target) => {
  const word = target.word;
  const stages = ["icon_guided", ...STAGE_TAGS.text_priority, ...STAGE_TAGS.real_interface];
  return [
    {
      asset_id: `asset_image_word_${word}`,
      asset_type: "image" as const,
      content_ref: `/assets/words/${encodeURIComponent(word)}.png`,
      semantic_tags: ["word", "icon", ...STAGE_TAGS.icon_guided],
      text_anchor: word,
      component_tags: target.component_tags,
    },
    {
      asset_id: `asset_audio_word_${word}`,
      asset_type: "audio_word" as const,
      content_ref: `/assets/audio/words/${encodeURIComponent(word)}.mp3`,
      semantic_tags: ["word", "audio", ...stages],
      text_anchor: word,
      component_tags: target.component_tags,
    },
    {
      asset_id: `asset_ui_screenshot_${word}`,
      asset_type: "ui_screenshot" as const,
      content_ref: `/assets/ui/phone_call/${encodeURIComponent(word)}.png`,
      semantic_tags: ["word", "ui_screenshot", ...STAGE_TAGS.real_interface],
      text_anchor: word,
      component_tags: target.component_tags,
    },
  ];
});

const TYPE_ORDER: Record<Asset["asset_type"], number> = {
  image: 0,
  ui_screenshot: 1,
  audio_word: 2,
  audio_sentence: 3,
  video: 4,
};

export function isKnownScene(sceneId: string): boolean {
  return sceneId === PHONE_CALL_SCENE_ID;
}

/**
 * Structured search: scene + stage + target word, deterministic order.
 *
 * Scene priming assets are scene-level, so the target word is ignored there —
 * that unit deliberately teaches no word (AC-4).
 */
export function searchAssets(input: {
  sceneId: string;
  stage: TeachingStage;
  targetWord: string;
}): Asset[] {
  if (!isKnownScene(input.sceneId)) return [];

  const pool =
    input.stage === "scene_priming"
      ? SCENE_PRIMING_ASSETS
      : WORD_ASSETS.filter((asset) => asset.text_anchor === input.targetWord);

  return pool
    .filter((asset) => asset.semantic_tags.includes(input.stage))
    .sort((a, b) => {
      const byType = TYPE_ORDER[a.asset_type] - TYPE_ORDER[b.asset_type];
      return byType !== 0 ? byType : a.asset_id.localeCompare(b.asset_id);
    });
}
