/**
 * Server-only: a value kept across requests while nothing it read has changed (the serialized routes use `./memo`;
 * this holds built objects). One store per call site, made at module level. Callers must not change what they get.
 * A game with its own database (tests) is never kept: the shared database's counters say nothing about it.
 */
import { getStatusDb } from '@/lib/game-status/statusDb';
import { dbBase, inherit, tracked, unchanged, type Deps } from './deps';
import { gameDeps, type FloorGame } from './game';

interface Kept<T> { key: string; value: T; deps: Deps }

/** Games held per call site: the switcher's games, with room for a few more. */
const MAX_GAMES = 8;

/** Values kept by name from the shared database; `key` holds what they stand on besides what the build reads. */
export function createKeepNamed<T>(max: number): (name: string, build: () => T, key?: string) => T {
  const kept = new Map<string, Kept<T>>();
  return (name, build, more = '') => {
    const key = `${dbBase(getStatusDb())}|${more}`;
    const hit = kept.get(name);
    if (hit && hit.key === key && unchanged(hit.deps)) { inherit(hit.deps); return hit.value; }
    kept.delete(name);
    const { value, deps } = tracked(build);
    kept.set(name, { key, value, deps });
    if (kept.size > max) kept.delete([...kept.keys()][0]);
    return value;
  };
}

export function createKeep<T>(): (game: FloorGame, build: () => T) => T {
  const keep = createKeepNamed<T>(MAX_GAMES);
  return (game, build) => {
    if (game.db !== getStatusDb() || game.injected) return build();
    // The build uses the game's snapshot, which was read before it: it stands on that as well.
    return keep(game.id, () => { inherit(gameDeps(game)); return build(); }, `${game.root ?? ''}|${JSON.stringify(game.def)}`);
  };
}
