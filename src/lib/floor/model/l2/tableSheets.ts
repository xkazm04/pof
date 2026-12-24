/** The seven sheets of a `table` record: affix, loot table, recipe, currency, vendor, faction, status effect. */
import { z } from 'zod';
import { Id, ShortText, Text } from '../shared';

const N = z.number();
const Int = z.number().int();
/** A record this row opens, when it has a page of its own. */
const Ref = z.strictObject({ kind: Id, key: Id });

export const AffixSheetSchema = z.strictObject({
  type: z.literal('affix'),
  side: z.enum(['prefix', 'suffix']),
  /** What it changes, in words ("item armour"), its unit and whether it takes away. */
  stat: ShortText, unit: z.string().max(20).optional(), lowers: z.boolean().optional(),
  spawnsOn: z.array(ShortText), minRarity: ShortText.optional(),
  /** How the effect carries over into this game's stats (reference rows only). */
  carry: z.strictObject({ grade: z.enum(['full', 'approximate', 'dropped']), reason: Text, targets: z.array(ShortText) }).optional(),
  tiers: z.array(z.strictObject({
    name: ShortText, opensAt: N, min: N.optional(), max: N.optional(), weight: N.optional(), on: z.array(ShortText).optional(), alignment: ShortText.optional(),
  })),
  /** An on/off effect: its tiers carry no value range. */
  flag: z.boolean().optional(),
});
export type AffixSheet = z.infer<typeof AffixSheetSchema>;

const Odds = z.array(z.strictObject({ name: ShortText, pct: N }));
export const LootSheetSchema = z.strictObject({
  type: z.literal('loot'),
  enemy: ShortText, rank: ShortText, enemyRef: Ref.optional(),
  /** The table's row in the catalog: what every table states. */
  base: z.strictObject({ dropChance: N.optional(), odds: Odds, bonusGold: N.optional() }),
  /** The worked design: chance and odds by how strong the enemy is. */
  sources: z.array(z.strictObject({ name: ShortText, dropChance: N, perKill: N, count: ShortText, odds: Odds.optional() })).optional(),
  drops: z.array(z.strictObject({ name: ShortText, sub: ShortText.optional(), ref: Ref.optional(), pct: N.optional(), note: Text.optional() })).optional(),
  classes: Odds.optional(),
  perHour: z.strictObject({ kills: N, items: N, lines: z.array(z.strictObject({ name: ShortText, value: N })), rareTarget: N.optional() }).optional(),
  dryStreak: z.strictObject({ threshold: N, ramp: N, cap: N }).optional(),
  tables: z.array(z.strictObject({ key: Id, name: ShortText, rank: ShortText, dropChance: N.optional(), top: N.optional() })),
});
export type LootSheet = z.infer<typeof LootSheetSchema>;

export const RecipeSheetSchema = z.strictObject({
  type: z.literal('recipe'),
  inputs: z.array(z.strictObject({ name: ShortText, qty: N.optional(), what: ShortText, from: Text.optional(), options: z.array(z.strictObject({ name: ShortText, ref: Ref.optional() })).optional() })),
  output: z.strictObject({ name: ShortText, qty: N.optional(), what: ShortText.optional(), effect: ShortText.optional(), ref: Ref.optional() }).optional(),
  gold: N.optional(),
  station: z.strictObject({ name: ShortText, tier: N.optional(), skill: N.optional(), seconds: N.optional() }).optional(),
  /** One brew against the same item off a shelf: what each costs and restores. Only when both ends state both. */
  worth: z.strictObject({ cost: N, life: N, shopPrice: N, shopLife: N }).optional(),
  unlock: z.strictObject({ how: Text, fallback: Text.optional() }).optional(),
});
export type RecipeSheet = z.infer<typeof RecipeSheetSchema>;

const Flow = z.array(z.strictObject({ name: ShortText, perHour: N, pct: N.optional(), formula: Text.optional(), why: Text.optional() }));
export const CurrencySheetSchema = z.strictObject({
  type: z.literal('currency'),
  flow: z.strictObject({ at: ShortText, sources: Flow, sinks: Flow, inTotal: N, outTotal: N, net: N, imbalancePct: N, bandPct: N.optional() }).optional(),
  orbs: z.array(z.strictObject({ name: ShortText, effect: ShortText, weight: N, perHour: N.optional(), oneEvery: ShortText.optional() })).optional(),
});
export type CurrencySheet = z.infer<typeof CurrencySheetSchema>;

export const VendorSheetSchema = z.strictObject({
  type: z.literal('vendor'),
  stock: z.array(z.strictObject({
    name: ShortText, ref: Ref.optional(), rarity: ShortText.optional(), itemLevel: N.optional(), qty: N.optional(), list: N.optional(), cost: N.optional(), buys: N.optional(), repair: N.optional(),
    rotating: z.boolean().optional(), needs: ShortText.optional(), hours: N.optional(),
  })),
  rules: z.array(z.strictObject({ label: ShortText, value: ShortText, note: Text.optional() })),
  /** The same two goods priced at every standing. `trade` absent: not recorded; a price `null`: that good's is not recorded. */
  standing: z.array(z.strictObject({ tier: ShortText, trade: z.boolean().optional(), discountPct: N.optional(), prices: z.array(N.nullable()) })).optional(),
  standingGoods: z.array(ShortText).optional(),
});
export type VendorSheet = z.infer<typeof VendorSheetSchema>;

export const FactionSheetSchema = z.strictObject({
  type: z.literal('faction'),
  ladder: z.array(z.strictObject({
    tier: ShortText, from: N.optional(), to: N.optional(), trade: z.boolean().optional(), discountPct: N.optional(), decayPerDay: N.optional(), label: Text.optional(), reward: Text.optional(), greeting: Text.optional(), mood: ShortText.optional(),
  })),
  moves: z.array(z.strictObject({ action: ShortText, delta: N.optional(), sets: z.boolean().optional(), often: ShortText.optional(), cap: ShortText.optional(), from: ShortText.optional() })),
  members: z.array(z.strictObject({ name: ShortText, role: ShortText, post: Text.optional(), ref: Ref.optional() })),
});
export type FactionSheet = z.infer<typeof FactionSheetSchema>;

export const StatusSheetSchema = z.strictObject({
  type: z.literal('status'),
  family: ShortText.optional(),
  duration: N.optional(), period: N.optional(), stacking: ShortText.optional(), maxStacks: Int.optional(), dispellable: z.boolean().optional(), damageType: ShortText.optional(),
  immunity: N.optional(),
  /** Damage per tick, as a positive amount. */
  tick: z.strictObject({ amount: N, count: Int, perSecond: N, total: N, basis: Text }).optional(),
  /** What it does to the target when it is not damage. */
  does: z.array(z.strictObject({ label: ShortText, value: ShortText, note: Text.optional() })).optional(),
  resist: z.array(z.strictObject({ label: ShortText, total: N, perSecond: N.optional(), unit: ShortText, note: Text.optional() })).optional(),
  /** The other damage-over-time effects from the same hit. */
  rivals: z.array(z.strictObject({ name: ShortText, total: N, perSecond: N, window: ShortText, stacking: Text, here: z.boolean().optional() })).optional(),
  /** The engine's own numbers where they differ from the design. */
  engine: z.array(z.strictObject({ label: ShortText, design: ShortText, built: ShortText })).optional(),
  /** What the planned test will prove. */
  checks: z.array(Text).optional(),
  /** Checks of the plan that name engine parts; counted, not shown. */
  checksLeftOut: N.optional(),
  sources: z.array(z.strictObject({ name: ShortText, ref: Ref.optional() })).optional(),
});
export type StatusSheet = z.infer<typeof StatusSheetSchema>;

export const SheetSchema = z.discriminatedUnion('type', [
  AffixSheetSchema, LootSheetSchema, RecipeSheetSchema, CurrencySheetSchema, VendorSheetSchema, FactionSheetSchema, StatusSheetSchema,
]);
export type Sheet = z.infer<typeof SheetSchema>;
