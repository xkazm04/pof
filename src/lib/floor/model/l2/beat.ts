/** `FloorL2` kind `beat`: one story beat, in its act. */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';

export const BeatSchema = Open({ kind: z.literal('beat'), ...RecordCore });
export type BeatItem = z.infer<typeof BeatSchema>;
