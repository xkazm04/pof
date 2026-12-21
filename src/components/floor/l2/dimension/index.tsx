'use client';

/** The Desk surface of a `dimension` record: one design dimension of a decision room: the question, the ruling, its evidence. */
import type { DeskContext } from '../L2Page';
import { Fields, asRec } from '../parts';
import type { DimensionItem } from '@/lib/floor/model/l2/dimension';

export default function DimensionPage({ item }: { ctx: DeskContext; item: DimensionItem }) {
  return <Fields value={asRec(item)} skip={['kind', 'l1']} />;
}
