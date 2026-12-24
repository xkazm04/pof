/**
 * Which game a council run belongs to, and the word to that game's open page that one of its runs moved.
 * A run's folder is inside the file area (`<db dir>/games/<gameId>/...`), so its first folder names the game. A run
 * whose folder names no game Poof knows belongs to none: nothing is guessed from its brief or its origin.
 */
import path from 'node:path';
import { fileAreaRoot } from '@/lib/council/area';
import { publishStatusChanged } from '@/lib/game-status/events';
import { isWellFormedGameId } from '@/lib/games/types';

/** The first folder of `outDir` under the file area, when it can be a game id. */
export function gameFolderOf(outDir: string, root: string = fileAreaRoot()): string | undefined {
  const rel = path.relative(path.resolve(root), path.resolve(outDir));
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return undefined;
  const first = rel.split(path.sep)[0];
  return isWellFormedGameId(first) ? first : undefined;
}

/** The page reads the game again: a seat started, ended or was stopped, or its run did. */
export function announceRun(outDir: string, root?: string): void {
  const gameId = gameFolderOf(outDir, root);
  if (gameId) publishStatusChanged(gameId, new Date().toISOString());
}
