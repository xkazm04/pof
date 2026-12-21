'use client';

/** The Desk surface of a `table` record: a rules record (affix, loot table, recipe, currency, vendor, faction, status effect). */
import type { DeskContext } from '../L2Page';
import { Fields, asRec } from '../parts';
import type { TableItem } from '@/lib/floor/model/l2/table';

export default function TablePage({ item }: { ctx: DeskContext; item: TableItem }) {
  return <Fields value={asRec(item)} skip={['kind', 'l1']} />;
}
