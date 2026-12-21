'use client';

/** The Desk surface of a `quest` record: one quest: beats, dialogue, proof. */
import type { DeskContext } from '../L2Page';
import { Fields, asRec } from '../parts';
import type { QuestItem } from '@/lib/floor/model/l2/quest';

export default function QuestPage({ item }: { ctx: DeskContext; item: QuestItem }) {
  return <Fields value={asRec(item)} skip={['kind', 'l1']} />;
}
