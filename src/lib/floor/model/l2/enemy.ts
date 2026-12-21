/** `FloorL2` kind `enemy`: an enemy of the combat lab: numbers, attacks, reactions. */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';

export const EnemySchema = Open({ kind: z.literal('enemy'), ...RecordCore });
export type EnemyItem = z.infer<typeof EnemySchema>;
