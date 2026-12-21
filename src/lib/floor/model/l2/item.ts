/** `FloorL2` kind `item`: a catalog item that is not a weapon (armor, consumables, ...). */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';

export const ItemSchema = Open({ kind: z.literal('item'), ...RecordCore });
export type ItemItem = z.infer<typeof ItemSchema>;
