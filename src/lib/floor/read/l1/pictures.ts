/**
 * The picture a row is shown by, the same one its page shows: the game's own file, else the copy Poof kept of a
 * picture the game moved or deleted. A kept copy says so (`imageFrom`) and never changes the row's state: the file is
 * still missing from the game.
 */
import type { FloorGame } from '../game';
import { imagePath, namedImagePath } from '../l0/snapshotAreas';
import { isPicture, keptCopy } from '../l2/assetPictures';

export interface RowPicture { image?: string; imageFrom?: string }

const day = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function rowPicture(game: FloorGame, image: unknown): RowPicture {
  const own = imagePath(game, image);
  if (own) return { image: own };
  const named = namedImagePath(game, image);
  const kept = named && isPicture(named) ? keptCopy(game, named) : undefined;
  return kept ? { image: kept.path, imageFrom: `The copy Poof kept${kept.at ? ` on ${day(kept.at)}` : ''}. The file is no longer in the game folder.` } : {};
}

/** The room's note when files are gone: how many, and how many of them a kept copy stands in for. */
export function goneNote(game: FloorGame, images: readonly unknown[], rows: readonly RowPicture[]): string | undefined {
  const named = images.map((im) => namedImagePath(game, im)).filter((p): p is string => !!p);
  const gone = images.filter((im) => namedImagePath(game, im) && !imagePath(game, im)).length;
  if (!gone) return undefined;
  const kept = rows.filter((r) => r.imageFrom).length;
  const shown = !kept ? 'Poof kept no copy' : kept === gone ? 'shown from Poof\u2019s kept copies' : `${kept} shown from Poof\u2019s kept copies`;
  return `${gone} of ${named.length} picture files are gone from the game folder, ${shown} (moved or deleted since the production was written; the agent rewrites the production to fix them)`;
}
