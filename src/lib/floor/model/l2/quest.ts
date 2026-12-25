/**
 * `FloorL2` kind `quest`: one quest read top to bottom: its beats in play order with proof, dialogue and voice, its
 * cast, places and reward, how far production is, what blocks it and what comes next.
 */
import { z } from 'zod';
import { Count, Id, RawState, ShortText, Text } from '../shared';
import { Open, RecordCore } from '../l2Base';
import { SceneSchema, StoryCastSchema, StoryStepSchema, TwinSchema } from './beat';

export const QuestSchema = Open({
  kind: z.literal('quest'), ...RecordCore,
  state: RawState,
  act: z.strictObject({ id: Id, title: ShortText, key: Id.optional() }).optional(),
  logline: Text.optional(),
  goal: Text.optional(),
  why: Text.optional(),
  approval: Text.optional(),
  beats: z.array(z.strictObject({ step: StoryStepSchema, scene: SceneSchema, twins: z.array(TwinSchema) })),
  cast: z.array(StoryCastSchema),
  /** Production steps in order, each with what its check said. */
  production: z.array(z.strictObject({ key: Id, label: ShortText, state: RawState, detail: Text.optional() })),
  voice: z.strictObject({ lines: Count, final: Count, approved: Count, outdated: Count, recorded: Count, temporary: Count, none: Count }),
  /** Two records that say different things about whether the quest was played, both in words. */
  conflict: Text.optional(),
  reward: z.strictObject({ cash: z.number().optional(), unlocks: z.array(z.strictObject({ type: ShortText, name: ShortText })) }).optional(),
  challenge: z.strictObject({ minutes: z.number(), enemies: Count, waves: Count, heatPeak: z.number(), fails: z.array(ShortText) }).optional(),
  systems: z.array(z.strictObject({ name: ShortText, isNew: z.boolean(), summary: Text })),
  blockers: z.array(z.strictObject({ title: ShortText, detail: Text.optional() })),
  /** Checks that did not pass and stop nothing, each let through by a written reason. */
  allowed: z.array(z.strictObject({ title: ShortText, detail: Text.optional() })).optional(),
  /** What the checks noticed that does not stop the quest. */
  warnings: z.array(z.strictObject({ title: ShortText, detail: Text.optional() })).optional(),
  /** Which copy of the quest is shown, said only when something about that is worth knowing. */
  copy: Text.optional(),
  /** Why the quest can not be read and where to look. With it, nothing else of the quest is known. */
  unreadable: Text.optional(),
  /** The first production step that has not passed. */
  next: z.strictObject({ label: ShortText, detail: Text.optional() }).optional(),
});
export type QuestItem = z.infer<typeof QuestSchema>;
