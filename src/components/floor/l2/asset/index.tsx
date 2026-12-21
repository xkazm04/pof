'use client';

/** The Desk surface of a `asset` record: a picture or model of the game's inventory (props, vehicles, HUD, effects, store art, poses). */
import type { DeskContext } from '../L2Page';
import { Fields, asRec } from '../parts';
import type { AssetItem } from '@/lib/floor/model/l2/asset';

export default function AssetPage({ item }: { ctx: DeskContext; item: AssetItem }) {
  return <Fields value={asRec(item)} skip={['kind', 'l1']} />;
}
