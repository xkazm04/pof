/**
 * Which built-in game's combat lab a game id reads (server only: it touches the filesystem through `gameRootFor`).
 *
 * A built-in game carries its own `combatLab`. A registered game (RTAI is `rtai`) has none of its own, but when its root
 * is the same folder as a built-in game's (`gtai`), the two are one game with two ids, so it reads that lab: the same
 * rule as the Floor Plan's `dataIds` (`@/lib/floor/read/game.ts`), derived from the roots, never a hard-coded pair.
 */
import path from 'node:path';
import { gameRootFor } from '@/lib/games/gameRoot';
import { BUILT_IN_GAME_IDS, type BuiltInGameId } from '@/lib/games/types';
import { builtInGame, isBuiltInGameId } from '@/lib/games/registry';

const norm = (p: string) => path.resolve(p).toLowerCase();

/** The built-in id whose combat lab `gameId` reads, or null when it has none. `gameId` must already be a known game. */
export function combatLabGameId(gameId: string): BuiltInGameId | null {
  if (isBuiltInGameId(gameId)) return builtInGame(gameId)?.combatLab ? gameId : null;
  const root = gameRootFor(gameId);
  if (!root) return null;
  for (const id of BUILT_IN_GAME_IDS) {
    if (!builtInGame(id)?.combatLab) continue;
    const other = gameRootFor(id);
    if (other && norm(other) === norm(root)) return id;
  }
  return null;
}
