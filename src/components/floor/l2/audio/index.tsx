'use client';

/** The Desk surface of a `audio` record: a sound of the game (music, SFX, ambience, voice sets). */
import type { DeskContext } from '../L2Page';
import { Fields, asRec } from '../parts';
import type { AudioItem } from '@/lib/floor/model/l2/audio';

export default function AudioPage({ item }: { ctx: DeskContext; item: AudioItem }) {
  return <Fields value={asRec(item)} skip={['kind', 'l1']} />;
}
