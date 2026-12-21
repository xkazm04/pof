'use client';

/** The Desk surface of a `encounter` record: a combat-map encounter: layout, waves, win and fail. */
import type { DeskContext } from '../L2Page';
import { Fields, asRec } from '../parts';
import type { EncounterItem } from '@/lib/floor/model/l2/encounter';

export default function EncounterPage({ item }: { ctx: DeskContext; item: EncounterItem }) {
  return <Fields value={asRec(item)} skip={['kind', 'l1']} />;
}
