/** `FloorL2` kind `pipeline`: a catalog record read through its production steps, for catalogs without a surface of their own. */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';

export const PipelineSchema = Open({ kind: z.literal('pipeline'), ...RecordCore });
export type PipelineItem = z.infer<typeof PipelineSchema>;
