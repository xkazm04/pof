/** `FloorL2` kind `dimension`: one design dimension of a decision room: the question, the ruling, its evidence. */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';

export const DimensionSchema = Open({ kind: z.literal('dimension'), ...RecordCore });
export type DimensionItem = z.infer<typeof DimensionSchema>;
