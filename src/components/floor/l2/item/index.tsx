'use client';

/** The Desk surface of a `item` record: a catalog item that is not a weapon (armor, consumables, ...). */
import type { DeskContext } from '../L2Page';
import { Fields, asRec } from '../parts';
import type { ItemItem } from '@/lib/floor/model/l2/item';

export default function ItemPage({ item }: { ctx: DeskContext; item: ItemItem }) {
  return <Fields value={asRec(item)} skip={['kind', 'l1']} />;
}
