// Repository layer — one learner's position inside one scene.
//
// The row is created on first entry at scene_priming and then updated in
// place. Stage legality is NOT checked here: `advance_stage` owns that and
// calls the shared `transitionStage` lookup.

import type { TeachingStage } from "@app/shared";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { sceneProgress } from "../db/schema.ts";

export interface SceneProgressRecord {
  learner_id: string;
  scene_id: string;
  group_index: number;
  word_index: number;
  current_word: string;
  stage: TeachingStage;
  updated_at: number;
}

export interface SaveSceneProgressInput {
  learnerId: string;
  sceneId: string;
  groupIndex: number;
  wordIndex: number;
  currentWord: string;
  stage: TeachingStage;
}

export async function findSceneProgress(
  db: Db,
  learnerId: string,
  sceneId: string,
): Promise<SceneProgressRecord | null> {
  const [row] = await db
    .select()
    .from(sceneProgress)
    .where(and(eq(sceneProgress.learnerId, learnerId), eq(sceneProgress.sceneId, sceneId)))
    .limit(1);
  return row ? toRecord(row) : null;
}

/** Insert the first position, or leave an existing one untouched. */
export async function ensureSceneProgress(
  db: Db,
  input: SaveSceneProgressInput,
): Promise<SceneProgressRecord> {
  await db
    .insert(sceneProgress)
    .values({
      learnerId: input.learnerId,
      sceneId: input.sceneId,
      groupIndex: input.groupIndex,
      wordIndex: input.wordIndex,
      currentWord: input.currentWord,
      stage: input.stage,
      updatedAt: new Date(),
    })
    .onConflictDoNothing();
  const existing = await findSceneProgress(db, input.learnerId, input.sceneId);
  if (!existing) throw new Error("scene progress insert returned no row");
  return existing;
}

export async function saveSceneProgress(db: Db, input: SaveSceneProgressInput): Promise<void> {
  await db
    .insert(sceneProgress)
    .values({
      learnerId: input.learnerId,
      sceneId: input.sceneId,
      groupIndex: input.groupIndex,
      wordIndex: input.wordIndex,
      currentWord: input.currentWord,
      stage: input.stage,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [sceneProgress.learnerId, sceneProgress.sceneId],
      set: {
        groupIndex: input.groupIndex,
        wordIndex: input.wordIndex,
        currentWord: input.currentWord,
        stage: input.stage,
        updatedAt: new Date(),
      },
    });
}

function toRecord(row: typeof sceneProgress.$inferSelect): SceneProgressRecord {
  return {
    learner_id: row.learnerId,
    scene_id: row.sceneId,
    group_index: row.groupIndex,
    word_index: row.wordIndex,
    current_word: row.currentWord,
    stage: row.stage as TeachingStage,
    updated_at: row.updatedAt.getTime(),
  };
}
