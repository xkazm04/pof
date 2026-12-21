/**
 * Server-only: a value kept across requests while nothing it read has changed (the serialized routes use `./memo`;
 * this holds built objects). One store per call site, made at module level. Callers must not change what they get.
 * A game with its own database (tests) is never kept: the shared database's version says nothing about it.
 */
import { getStatusDb } from '@/lib/game-status/statusDb';
import { dbVersion, inherit, tracked, unchanged, type Deps } from './deps';
import type { FloorGame } from './game';

interface Kept<T> { key: string; value: T; deps: Deps }

/** Games held per call site: the switcher's games, with room for a few more. */
const MAX_GAMES = 8;

export function createKeep<T>(): (game: FloorGame, build: () => T) => T {
  const kept = new Map<string, Kept<T>>();
  return (game, build) => {
    if (game.db !== getStatusDb() || game.injected) return build();
    const key = `${dbVersion(game.db)}|${game.root ?? ''}|${JSON.stringify(game.def)}`;
    const hit = kept.get(game.id);
    if (hit && hit.key === key && unchanged(hit.deps)) { inherit(hit.deps); return hit.value; }
    kept.delete(game.id);
    const { value, deps } = tracked(build);
    kept.set(game.id, { key, value, deps });
    if (kept.size > MAX_GAMES) kept.delete([...kept.keys()][0]);
    return value;
  };
}
