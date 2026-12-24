/**
 * Server-only: an answer found once in a read and given again to whoever asks the same question in it. It lives as
 * long as the read (one `FloorGame`) and no longer, and every asker inherits what the answer depended on (`./deps`).
 */
import type { Result } from '@/types/result';
import { inherit, tracked } from './deps';
import { perRead, type FloorGame } from './game';
import { pofGameDir, resolveGameFile, type PlacesDeps, type ResolvedFile, type ResolveError } from './places';

export function trackedOnce<T>(game: FloorGame, key: string, find: () => T): T {
  const had = perRead(game, key, () => tracked(find));
  inherit(had.deps);
  return had.value;
}

/** `resolveGameFile` with all its guards, once per path and folders in a read. `from`: where to look (default: both). */
export function resolveOnce(game: FloorGame, rel: string, from: PlacesDeps = { gameRoot: game.root }): Result<ResolvedFile, ResolveError> {
  const pofDir = from.pofDir ?? pofGameDir(game.id), realRoots = perRead(game, 'real-roots', () => new Map<string, string>());
  return trackedOnce(game, `file\u0000${String(from.gameRoot)}\u0000${pofDir}\u0000${rel}`, () => resolveGameFile(game.id, rel, { ...from, pofDir, realRoots }));
}
