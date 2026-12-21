/**
 * `FloorL2` kind `enemy`: an enemy of the combat lab as a combat sheet. Every number is a row of the game's own tables;
 * a figure carries the values of the game's other enemies so a comparison is computed from the same table, never typed.
 */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';
import { Count, Id, MediaItemSchema, RawState, ShortText, Text } from '../shared';

/** One figure beside the same figure of every enemy (`others` includes this one, lowest first). */
export const EnemyFigureSchema = z.strictObject({
  key: Id, label: ShortText, value: z.number(), unit: ShortText.optional(), note: Text.optional(),
  others: z.array(z.strictObject({ id: Id, name: ShortText, value: z.number() })),
});
export type EnemyFigure = z.infer<typeof EnemyFigureSchema>;

/** One attack on a clock: the warning, the strike, then the time before the next one. Seconds. */
export const EnemyAttackSchema = z.strictObject({
  id: Id, name: ShortText,
  /** `main` or the close answer. */
  role: ShortText,
  melee: z.boolean(),
  /** Built but not running in the game as the tables stand. */
  off: Text.optional(),
  tellS: z.number(),
  /** The end of the warning during which the aim no longer follows. */
  lockS: z.number().optional(),
  activeS: z.number(),
  cooldownS: z.number(),
  /** The opening after a miss, when the tables give one. */
  open: z.strictObject({ s: z.number(), label: ShortText }).optional(),
  reachM: z.number(),
  /** The table starts this attack from farther away than it can hit. */
  short: Text.optional(),
  rounds: Count.optional(),
  damage: z.strictObject({ value: z.number(), unit: ShortText, note: Text.optional() }).optional(),
  notes: z.array(ShortText).optional(),
});
export type EnemyAttack = z.infer<typeof EnemyAttackSchema>;

export const EnemyAppearanceSchema = z.strictObject({
  place: ShortText, detail: ShortText, state: z.enum(['in', 'out', 'test']), count: Count.optional(),
  /** Who shares the wave with it. */
  with: z.array(z.strictObject({ id: Id, name: ShortText, count: Count.optional() })).optional(),
});
export type EnemyAppearance = z.infer<typeof EnemyAppearanceSchema>;

export const EnemySchema = Open({
  kind: z.literal('enemy'),
  ...RecordCore,
  body: ShortText.optional(),
  tier: z.number().optional(),
  /** `deployed`, `in_pipeline`, `retired`, when the game keeps a register. */
  status: RawState.optional(),
  /** How far it is, from the register's checks (`read/l2/enemyChecks`). */
  coverage: z.strictObject({
    state: RawState, done: Count, total: Count,
    next: z.strictObject({ id: Id, title: ShortText, state: RawState, reason: Text.optional() }).optional(),
  }).optional(),
  media: z.array(MediaItemSchema).optional(),
  /** Why the picture is not of this enemy alone, or that there is none. */
  mediaNote: Text.optional(),
  figures: z.array(EnemyFigureSchema),
  attacks: z.array(EnemyAttackSchema),
  /** Behaviours and reactions in words. */
  traits: z.array(z.strictObject({ name: ShortText, text: Text, off: z.boolean().optional() })).optional(),
  /** Damage it takes, as a multiplier (1 = unchanged). */
  defence: z.strictObject({
    front: z.number().optional(), arcDeg: z.number().optional(), rear: z.number().optional(),
    types: z.array(z.strictObject({ type: ShortText, mult: z.number(), ignoresPlate: z.boolean().optional() })),
  }).optional(),
  /** Who it meets, and where. */
  appearances: z.array(EnemyAppearanceSchema).optional(),
  checks: z.array(z.strictObject({ id: Id, title: ShortText, state: RawState, note: Text.optional() })).optional(),
  /** The player's health the damage figures are read against. */
  playerHp: z.number().optional(),
});
export type EnemyItem = z.infer<typeof EnemySchema>;
