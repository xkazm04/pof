'use client';

/** The Desk surface of a `enemy` record: an enemy of the combat lab: numbers, attacks, reactions. */
import type { DeskContext } from '../L2Page';
import { Fields, asRec } from '../parts';
import type { EnemyItem } from '@/lib/floor/model/l2/enemy';

export default function EnemyPage({ item }: { ctx: DeskContext; item: EnemyItem }) {
  return <Fields value={asRec(item)} skip={['kind', 'l1']} />;
}
