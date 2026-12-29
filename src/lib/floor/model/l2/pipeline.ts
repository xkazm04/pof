/**
 * `FloorL2` kind `pipeline`: a record read through its steps: a record of a game's own collections through the parts
 * the collection names, and a row of the sample catalogs no other kind draws through its production steps.
 * `overview` is the record itself, in the shape that suits its catalog; each step carries what it wrote as blocks,
 * where it stands, and the reviewer's verdict.
 */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';
import { Count, Id, OpenFileSchema, ShortText, Text } from '../shared';
import { BlockSchema } from './pipelineBlocks';
import { RuleStepSchema } from './rules';

export const PipelineStepSchema = RuleStepSchema.extend({
  blocks: z.array(BlockSchema).optional(),
  /** What the step is for, as the end of "This step is about ...". */
  purpose: ShortText.optional(),
  /** A part nobody reported on is `unknown`; one the record does not need is `n/a`. */
  state: z.enum(['done', 'reported', 'partial', 'missing', 'unknown', 'n/a']),
  /** Fields of the step's result kept for the tools (engine wiring, working notes): not drawn, and not under Sources. */
  left: Count.optional(),
  /** Parts of the result past what one step draws. */
  cut: Count.optional(),
  /** Texts in engine words, not drawn; Sources lists them. */
  noted: Count.optional(),
  /** The file that shows it is done. */
  open: OpenFileSchema.optional(),
  /** A step of a game's own record: who reported it and when, in words, and whether they named what shows it. */
  reported: z.strictObject({ words: Text, proven: z.boolean() }).optional(),
});
export type PipelineStep = z.infer<typeof PipelineStepSchema>;

export const PipelineSchema = Open({
  kind: z.literal('pipeline'), ...RecordCore,
  /** A record of the game's own collections: what Sources reads the stored record by. */
  own: z.strictObject({ collection: Id, id: Id }).optional(),
  /** What it is, in one word ("Cutscene"). */
  shelf: ShortText, tags: z.array(ShortText).optional(),
  figures: z.array(z.strictObject({ label: ShortText, value: z.union([z.string().min(1).max(40), z.number()]) })).optional(),
  overview: z.array(BlockSchema), steps: z.array(PipelineStepSchema),
  /** Where it stands, in words, when no count of steps can say it (no steps, a lost list, a removed record). */
  stands: Text.optional(),
  /** Who reported the record, and when. */
  written: Text.optional(),
  history: z.array(z.strictObject({ who: z.string(), at: z.string(), reason: z.string() })).optional(),
  /** Said when the overview rests on something a reader could mistake for more than it is. */
  caveat: Text.optional(),
});
export type PipelineItem = z.infer<typeof PipelineSchema>;
