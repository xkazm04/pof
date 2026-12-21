/** `FloorL2` kind `table`: a rules record (affix, loot table, recipe, currency, vendor, faction, status effect). */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';

export const TableSchema = Open({ kind: z.literal('table'), ...RecordCore });
export type TableItem = z.infer<typeof TableSchema>;
