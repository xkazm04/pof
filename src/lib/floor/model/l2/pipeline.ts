/**
 * `FloorL2` kind `pipeline`: a catalog row read through its production steps, for every catalog no other kind draws.
 * `overview` is the record itself, in the shape that suits its catalog; each step carries what it wrote as blocks,
 * where it stands, and the reviewer's verdict.
 */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';
import { Count, ShortText, Text } from '../shared';
import { BlockSchema } from './pipelineBlocks';
import { RuleStepSchema } from './rules';

export const PipelineStepSchema = RuleStepSchema.extend({
  blocks: z.array(BlockSchema).optional(),
  /** What the step is for, as the end of "This step is about ...". */
  purpose: ShortText.optional(),
  /** Parts of the step's result this page leaves out (engine wiring, working notes). */
  left: Count.optional(),
});
export type PipelineStep = z.infer<typeof PipelineStepSchema>;

export const PipelineSchema = Open({
  kind: z.literal('pipeline'), ...RecordCore,
  /** What it is, in one word ("Cutscene"). */
  shelf: ShortText, tags: z.array(ShortText).optional(),
  figures: z.array(z.strictObject({ label: ShortText, value: z.union([z.string().min(1).max(40), z.number()]) })).optional(),
  overview: z.array(BlockSchema), steps: z.array(PipelineStepSchema),
  /** Said when the overview rests on something a reader could mistake for more than it is. */
  caveat: Text.optional(),
});
export type PipelineItem = z.infer<typeof PipelineSchema>;
