/**
 * `FloorL2` kind `encounter`: one row of the combat catalog. An `arena` is a fight with a place (the plan to scale, the
 * waves, the hazards, how it is won and lost, the threat it adds up to); a `combo` is a chain of weapon strikes beside
 * every other chain. Lengths are metres, times seconds; north is up (+y). Every number is the record's own or is worked
 * out from the record's own numbers.
 */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';
import { Count, Id, ShortText, Text } from '../shared';
import { RuleIconSchema, RuleStepSchema, SiblingSchema } from './rules';

const PointSchema = z.tuple([z.number(), z.number()]);
export type Point = z.infer<typeof PointSchema>;
const RefSchema = z.strictObject({ kind: Id, key: Id });

export const HazardSchema = z.strictObject({
  id: Id, name: ShortText, at: z.array(PointSchema).min(1), text: Text,
  /** A disc: its radius in each wave. */
  radii: z.array(z.number()).optional(),
  /** Seconds the disc takes to reach the next radius, and the delays that may be drawn before it starts. */
  growS: z.number().optional(), delaysS: z.array(z.number()).optional(),
});
export type Hazard = z.infer<typeof HazardSchema>;

export const WaveSchema = z.strictObject({
  n: Count, count: Count, enemy: ShortText, ref: RefSchema.optional(),
  makeup: ShortText.optional(), everyS: z.number().optional(), delayS: z.number().optional(),
  /** Where they appear, in order; `leads`: the first one is the leader. */
  spots: z.array(PointSchema), leads: z.boolean().optional(),
  /** Every place the game may draw from, when it draws. */
  pool: z.array(PointSchema).optional(),
  /** The same group on another side of the room. */
  sides: z.array(z.strictObject({ key: Id, label: ShortText, spots: z.array(PointSchema) })).optional(),
  /** Life of the whole wave; `lifeTo` when the leader's draw raises it. */
  life: z.number().optional(), lifeTo: z.number().optional(), hurtPerS: z.number().optional(), deadlyAfterS: z.number().optional(), floorTaken: z.number().optional(),
});
export type Wave = z.infer<typeof WaveSchema>;

export const StrikeSchema = z.strictObject({ name: ShortText, damage: z.number(), tellS: z.number(), activeS: z.number(), recoverS: z.number(), share: z.number().optional() });
export type Strike = z.infer<typeof StrikeSchema>;

export const BudgetSchema = z.strictObject({
  parts: z.array(z.strictObject({ label: ShortText, value: z.number() })),
  score: z.number(), target: z.number(), low: z.number(), high: z.number(),
  softest: z.number().optional(), hardest: z.number().optional(), basis: Text.optional(),
});
export type Budget = z.infer<typeof BudgetSchema>;

export const ArenaSchema = z.strictObject({
  sideM: z.number(), entrance: PointSchema.optional(),
  cover: z.array(z.strictObject({ at: PointSchema, wideM: z.number() })), holds: z.array(PointSchema),
  hazards: z.array(HazardSchema), waves: z.array(WaveSchema), waitsForKills: z.boolean().optional(),
  strikes: z.array(StrikeSchema),
  /** What the leader may be this time: its one modifier. */
  leader: z.array(z.strictObject({ name: ShortText, effect: Text, answer: Text.optional(), life: z.number().optional() })).optional(),
  budget: BudgetSchema.optional(),
  /** What the game draws anew for each run. */
  varies: z.array(z.strictObject({ name: ShortText, ways: Count })).optional(), runs: Count.optional(),
  win: Text.optional(), lose: Text.optional(), after: z.array(Text).optional(), thesis: Text.optional(),
  /** The life of the player the damage figures are read against. */
  playerLife: z.number().optional(),
});
export type Arena = z.infer<typeof ArenaSchema>;

/** One figure of the chain beside the same figure of every chain (`others` includes this one). */
export const ComboFigureSchema = z.strictObject({
  key: Id, label: ShortText, value: z.number(), unit: ShortText.optional(), note: Text.optional(),
  others: z.array(z.strictObject({ id: Id, name: ShortText, value: z.number() })),
});
export const ComboSchema = z.strictObject({
  weapon: ShortText, strikes: z.array(ShortText), seconds: z.number(), damagePerS: z.number(),
  figures: z.array(ComboFigureSchema),
  /** Every chain of the catalog, for the length-against-damage plot. */
  field: z.array(z.strictObject({ id: Id, name: ShortText, weapon: ShortText, seconds: z.number(), damagePerS: z.number(), strikes: Count })),
  findings: z.array(z.strictObject({ ok: z.boolean(), text: ShortText })),
});
export type Combo = z.infer<typeof ComboSchema>;

export const EncounterSchema = Open({
  kind: z.literal('encounter'), ...RecordCore,
  steps: z.array(RuleStepSchema), icon: RuleIconSchema.optional(),
  /** A generated picture of the place, bound to the record. Not a frame from the game. */
  picture: RuleIconSchema.optional(),
  arena: ArenaSchema.optional(), combo: ComboSchema.optional(),
  siblings: z.array(SiblingSchema).optional(), conflicts: z.array(Text).optional(),
});
export type EncounterItem = z.infer<typeof EncounterSchema>;
