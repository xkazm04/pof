/** `item`: a non-weapon item of a catalog game: its tooltip, its place among its peers, affix slots, economy, steps. */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';
import { Id, ShortText, Text } from '../shared';
import { AmountSchema, RuleCore } from './rules';

/** One tooltip line and the part it plays (`base` figures, `implicit`, `prefix`, `suffix`, `fixed`, `rule`, `effect`). */
export const TooltipLineSchema = z.strictObject({
  role: z.enum(['base', 'implicit', 'prefix', 'suffix', 'fixed', 'rule', 'effect', 'affix']),
  text: ShortText,
  /** The affix family the line comes from ("of the Bear"). */
  name: ShortText.optional(),
});
export type TooltipLine = z.infer<typeof TooltipLineSchema>;

export const PeerStatSchema = z.strictObject({
  label: ShortText,
  value: z.number(),
  shown: ShortText,
  /** 1 = highest of `of` peers that carry the stat (this item included). */
  rank: z.number().int().min(1),
  of: z.number().int().min(1),
  tied: z.boolean().optional(),
  min: z.number(),
  max: z.number(),
  median: z.number(),
  points: z.array(z.strictObject({ key: Id, name: ShortText, value: z.number() })),
});
export type PeerStat = z.infer<typeof PeerStatSchema>;

export const AffixFamilySchema = z.strictObject({
  name: ShortText,
  slot: ShortText,
  unit: z.string().max(40).optional(),
  tiers: z.array(z.strictObject({ tier: ShortText, opensAt: z.number(), min: z.number(), max: z.number(), weight: z.number().optional() })),
});
export type AffixFamily = z.infer<typeof AffixFamilySchema>;

export const ItemSchema = Open({
  kind: z.literal('item'),
  ...RecordCore,
  ...RuleCore,
  type: ShortText,
  slot: ShortText,
  /** How many other items share its slot. */
  others: z.number().int().optional(),
  rarity: ShortText.optional(),
  itemLevel: z.number().optional(),
  requiredLevel: z.number().optional(),
  description: Text.optional(),
  /** `designed`: written by the tooltip step. `catalog`: composed here from the item's row; not a written tooltip. */
  tooltip: z.strictObject({
    basis: z.enum(['designed', 'catalog', 'reference']),
    name: ShortText, typeLine: ShortText, rarity: ShortText.optional(), lines: z.array(TooltipLineSchema),
    flavour: Text.optional(), footer: z.array(ShortText).optional(),
  }),
  peers: z.strictObject({ scope: ShortText, count: z.number().int(), stats: z.array(PeerStatSchema), words: z.array(z.strictObject({ label: ShortText, value: ShortText, same: z.number().int(), of: z.number().int() })), note: Text.optional() }).optional(),
  affixes: z.strictObject({
    prefix: z.strictObject({ used: z.number().int(), max: z.number().int() }).optional(),
    suffix: z.strictObject({ used: z.number().int(), max: z.number().int() }).optional(),
    fixed: z.number().int().optional(),
    none: ShortText.optional(),
    families: z.array(AffixFamilySchema),
  }).optional(),
  economy: z.strictObject({
    value: z.number().optional(), sell: z.number().optional(), power: z.number().optional(), pricePerPower: z.number().optional(),
    split: z.array(AmountSchema),
  }).optional(),
});
export type ItemItem = z.infer<typeof ItemSchema>;
