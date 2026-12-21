/**
 * Server-only: how far an inventory item is, and why, in one place, so a room's row, a room's count and the item's
 * page say the same. The production's own word decides, with one correction: an item called done whose picture is no
 * longer in the game folder is partial, because the game cannot use it now. The stored production is not changed.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { L1Coverage } from '@/lib/floor/types';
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

export function artState(game: FloorGame, item: Pick<Item, 'state' | 'image'>): ArtState {
  const stated: L1Coverage = item.state === 'na' ? 'n/a' : itemCoverage(item.state);
  const named = namedImagePath(game, item.image);
  const gone = !!named && isPicture(named) && !imagePath(game, item.image);
  if (!gone) return { state: stated, gone };
  return { state: stated === 'done' ? 'partial' : stated, gone, ...(stated === 'done' || stated === 'partial' ? { why: GONE } : {}) };
}
