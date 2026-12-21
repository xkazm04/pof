/** `FloorL2` kind `quest`: one quest: beats, dialogue, proof. */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';

export const QuestSchema = Open({ kind: z.literal('quest'), ...RecordCore });
export type QuestItem = z.infer<typeof QuestSchema>;
