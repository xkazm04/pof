/** `FloorL2` kind `encounter`: a combat-map encounter: layout, waves, win and fail. */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';

export const EncounterSchema = Open({ kind: z.literal('encounter'), ...RecordCore });
export type EncounterItem = z.infer<typeof EncounterSchema>;
