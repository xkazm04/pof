/**
 * Shared by the `item` and `table` records: a production step with its reason in plain words and the reviewer's
 * verdict, the other records of the same shelf, and a labelled amount. `raw` keeps the check's own words for Sources.
 */
import { z } from 'zod';
import { Id, ShortText, Text } from '../shared';

/** What a reviewer said about one step. `theme` is a plain summary, `quote` the reviewer's own key sentence. */
export const VerdictSchema = z.strictObject({
  by: z.enum(['design', 'picture', 'owner']),
  passed: z.boolean(),
  score: z.number().optional(),
  theme: ShortText.optional(),
  quote: Text.optional(),
  full: Text.optional(),
  /** The step changed after this verdict. */
  older: z.boolean().optional(),
});
export type RuleVerdict = z.infer<typeof VerdictSchema>;

export const RuleStepSchema = z.strictObject({
  name: ShortText,
  state: z.enum(['done', 'partial', 'missing']),
  reason: Text,
  verdict: VerdictSchema.optional(),
  /** Not one of the pipeline's own steps (an earlier or side production). */
  extra: z.boolean().optional(),
  raw: Text.optional(),
});
export type RuleStep = z.infer<typeof RuleStepSchema>;

export const SiblingSchema = z.strictObject({ kind: Id, key: Id, name: ShortText, sub: ShortText.optional() });
export type Sibling = z.infer<typeof SiblingSchema>;

/** A generated icon bound to the record: production art, not a picture from the running game. */
export const RuleIconSchema = z.strictObject({ url: z.string().regex(/^\/api\/visual-gen\/icon\/[\w.-]+$/), verdict: VerdictSchema.optional() });

/** A named line with a number and its unit. */
export const AmountSchema = z.strictObject({ label: ShortText, value: z.number(), note: Text.optional() });
export type Amount = z.infer<typeof AmountSchema>;

export const RuleCore = {
  steps: z.array(RuleStepSchema),
  siblings: z.array(SiblingSchema).optional(),
  /** What the shelf is called ("Rings", "Prefixes on armour"). */
  siblingsLabel: ShortText.optional(),
  /** Decisions nobody has written yet, in plain words. */
  undecided: z.array(ShortText).optional(),
  /** Places where two of the record's own sources disagree. */
  conflicts: z.array(Text).optional(),
  origin: ShortText.optional(),
  icon: RuleIconSchema.optional(),
};
