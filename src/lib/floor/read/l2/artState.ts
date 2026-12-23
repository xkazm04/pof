/**
 * Server-only: how far an inventory item is, and why, in one place, so a room's row, a room's count and the item's
 * page say the same. The production's own word decides, read as every done claim is (`../claims`: without a proof it is
 * Reported done), with one correction: an item called done whose picture is no longer in the game folder is partial,
 * because the game cannot use it now. The stored production is not changed.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { L1Coverage } from '@/lib/floor/types';
import { claimState, claimWords, proofReader } from '../claims';
import { itemCoverage } from '../derive';
import type { FloorGame } from '../game';
import { imagePath, namedImagePath } from '../l0/snapshotAreas';
import { isPicture } from './assetPictures';

type Item = NonNullable<StatusSnapshot['production']>['inventory'][number]['items'][number];

export interface ArtState {
  state: L1Coverage;
  /** The production names a picture the game folder does not hold. */
  gone: boolean;
  /** Why it is not done, in a plain sentence, when the files say so. */
  why?: string;
}

const GONE = 'The picture made for it is no longer in the game folder, so the game cannot use it now.';

export function artState(game: FloorGame, item: Pick<Item, 'state' | 'image' | 'proof'>): ArtState {
  const read = proofReader(game);
  const stated: L1Coverage = itemCoverage(claimState(item, read));
  const finished = stated === 'done' || stated === 'reported';
  const named = namedImagePath(game, item.image);
  const gone = !!named && isPicture(named) && !imagePath(game, item.image);
  if (!gone) return { state: stated, gone, ...(stated === 'reported' ? { why: claimWords(item, read) } : {}) };
  return { state: finished ? 'partial' : stated, gone, ...(finished || stated === 'partial' ? { why: GONE } : {}) };
}

/** The item's state in its own words (`todo`, not `missing`), as its row and its tile carry it. */
export function itemState(game: FloorGame, item: Item): Item['state'] | 'reported' {
  const { state } = artState(game, item);
  return state === 'reported' || state === 'partial' ? state : item.state;
}
