/** `table`: a rules record of a catalog game (affix, loot table, recipe, currency, vendor, faction, status effect). */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';
import { Text } from '../shared';
import { RuleCore } from './rules';
import { SheetSchema } from './tableSheets';

export const TableSchema = Open({
  kind: z.literal('table'),
  ...RecordCore,
  ...RuleCore,
  description: Text.optional(),
  sheet: SheetSchema,
});
export type TableItem = z.infer<typeof TableSchema>;
