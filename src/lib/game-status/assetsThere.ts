/**
 * Server-only: is an imported file still there? A row of `gs_assets` outlives its file, and a count of rows must not
 * count a file that is gone as there. One rule for the snapshot, the plan's tile and the asset room:
 *  - `there`: found in the game's folder or in Poof's;
 *  - `gone`: it had a folder and is in neither now;
 *  - `neither`: it was never found in either (no folder was ever recorded for it);
 *  - `not-known`: not found, and the game's folder can not be reached, so nothing can be said. Never `gone`.
 */
import fs from 'node:fs';
import type { AssetSummary } from '@pof-std/contracts';
import { placesOf, resolveGameFile, type FileHome, type PlacesDeps } from '@/lib/floor/read/places';

export type Presence = 'there' | 'gone' | 'neither' | 'not-known';

export function gameReached(root: string | null | undefined): boolean {
  if (!root) return false;
  try { return fs.statSync(root, { throwIfNoEntry: false })?.isDirectory() === true; } catch { return false; }
}

export function presenceOf(found: boolean, home: FileHome | null | undefined, reached: boolean): Presence {
  if (found) return 'there';
  // Poof's own folder is always within reach: a file kept there and not found is gone.
  if (home === 'poof') return 'gone';
  if (!reached) return 'not-known';
  return home ? 'gone' : 'neither';
}

/** The one sentence for it. */
export const goneWords = (total: number, gone: number): string =>
  `${total} ${total === 1 ? 'file' : 'files'}, ${gone} of them ${gone === 1 ? 'is' : 'are'} not there any more.`;

export interface SummaryRow { id: string; path: string | null; home: FileHome | null; stage: string | null; category: string | null }

/**
 * The snapshot's counts. `total` is every import; the tallies leave out what is known not to be there, and `gone` and
 * `inNeither` say how many that is. `look` false: the folders are not looked into, and only the imports are counted.
 */
export function assetSummary(gameId: string, rows: readonly SummaryRow[], look: boolean, deps?: PlacesDeps): AssetSummary {
  const places: PlacesDeps = { ...(deps ?? (look && rows.length ? placesOf(gameId) : {})), realDirs: new Map() };
  const reached = look && gameReached(places.gameRoot);
  const n = { there: 0, gone: 0, neither: 0, 'not-known': 0 };
  const byStage: Record<string, number> = {}, byCategory: Record<string, number> = {};
  const add = (into: Record<string, number>, key: string | null) => { const k = key ?? 'unknown'; into[k] = (into[k] ?? 0) + 1; };
  for (const r of rows) {
    const is = look ? presenceOf(resolveGameFile(gameId, r.path ?? r.id, places).ok, r.home, reached) : 'there';
    n[is]++;
    if (is === 'gone' || is === 'neither') continue;
    add(byStage, r.stage);
    add(byCategory, r.category);
  }
  return {
    total: rows.length, byStage, byCategory,
    ...(n.gone ? { gone: n.gone } : {}), ...(n.neither ? { inNeither: n.neither } : {}), ...(n['not-known'] ? { notKnown: n['not-known'] } : {}),
  };
}
