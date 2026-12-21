'use client';

/** The Desk surface of a `beat` record: one story beat, in its act. */
import type { DeskContext } from '../L2Page';
import { Fields, asRec } from '../parts';
import type { BeatItem } from '@/lib/floor/model/l2/beat';

export default function BeatPage({ item }: { ctx: DeskContext; item: BeatItem }) {
  return <Fields value={asRec(item)} skip={['kind', 'l1']} />;
}
