/**
 * Server-only: where a game's files live for the Floor Plan, and the one resolver every reader and the media route
 * use. Two places, and the place says whose a file is (`homeOf`):
 *
 *  1. the game root (`gameRootFor`: the game's own repo): what the game itself uses. Poof only reads it;
 *  2. Poof's per-game area `<dir of the DB>/games/<gameId>/` (`~/.pof/games/<id>/` by default): what only helps to make
 *     the game (concepts, references, captures, derived clips). It never ships and the game never reads it.
 *
 * A path is looked for in that order, so a file of the game is never hidden behind a copy of the same name.
 *
 * A path from outside is checked twice, like the Studio's `fileArea`: lexically (relative, no `..`,
 * no NUL, stays inside after `path.resolve`) and on disk (the real path, links followed, stays inside the real root).
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveDbPath } from '@/lib/db';
import { gameRootFor } from '@/lib/games/gameRoot';
import { isWellFormedGameId } from '@/lib/games/types';
import { isInside, lexicalInside } from '@/lib/decision-studio/fileArea';
import type { Result } from '@/types/result';
import { dependOnFile } from './deps';

type Env = Readonly<Record<string, string | undefined>>;

/** `<db dir>/games/<gameId>`, absolute (the folder may not exist yet). Throws on a malformed id. */
export function pofGameDir(gameId: string, env: Env = process.env): string {
  if (!isWellFormedGameId(gameId)) throw new Error(`not a game id: ${JSON.stringify(gameId)}`);
  return path.join(path.dirname(path.resolve(resolveDbPath(env))), 'games', gameId);
}

/** Both folders of a game, looked up once: for a caller that resolves many paths. */
export const placesOf = (gameId: string): PlacesDeps => ({ gameRoot: gameRootFor(gameId), pofDir: pofGameDir(gameId) });

/** Whose a file is: `game`, its own; `poof`, kept to help make it. */
export type FileHome = 'game' | 'poof';

/** Whose the file at `rel` is, by the folder that holds it; undefined when neither does. */
export function homeOf(gameId: string, rel: string, deps: PlacesDeps = {}): FileHome | undefined {
  const f = resolveGameFile(gameId, rel, deps);
  return f.ok ? (f.data.place === 'pof' ? 'poof' : 'game') : undefined;
}

export interface ResolvedFile {
  abs: string;
  /** Which place held it. */
  place: 'game-root' | 'pof';
  size: number;
}

export type ResolveError = { error: string; status: 400 | 404 };

export interface PlacesDeps {
  /** Default `gameRootFor(gameId)`. */
  gameRoot?: string | null;
  /** Default `pofGameDir(gameId)`. */
  pofDir?: string;
  /** The real path of each folder one read has looked up (`./once`), null for one that is not there. Never kept longer. */
  realDirs?: Map<string, string | null>;
}

/** The real path of a folder, links followed; null when it cannot be read. */
function realDir(dir: string, kept: PlacesDeps['realDirs']): string | null {
  const had = kept?.get(dir);
  if (had !== undefined) return had;
  let real: string | null;
  try { real = fs.realpathSync(dir); } catch { real = null; }
  kept?.set(dir, real);
  return real;
}

/** The roots to try for a game, game root first; a root not on disk is skipped. */
export function gameFileRoots(gameId: string, deps: PlacesDeps = {}): { place: ResolvedFile['place']; root: string }[] {
  const out: { place: ResolvedFile['place']; root: string }[] = [];
  const root = deps.gameRoot === undefined ? gameRootFor(gameId) : deps.gameRoot;
  if (root) out.push({ place: 'game-root', root });
  const pof = deps.pofDir ?? pofGameDir(gameId);
  dependOnFile(pof);
  if (realDir(pof, deps.realDirs) !== null) out.push({ place: 'pof', root: pof });
  return out;
}

/**
 * Resolve `rel` to an existing regular file inside one of the game's two places. `..`, an absolute path and a link that
 * leaves its root are 400; a file in neither place is 404.
 *
 * A read asks for thousands of files in few folders, so the real path is the folder's, looked up once, and the file's own
 * name. Only a file that is itself a link is followed by itself. Either way the REAL path is what must stay inside.
 */
export function resolveGameFile(gameId: string, rel: string, deps: PlacesDeps = {}): Result<ResolvedFile, ResolveError> {
  if (typeof rel !== 'string' || rel.trim() === '') return { ok: false, error: { error: 'path is required', status: 400 } };
  const roots = gameFileRoots(gameId, deps);
  if (roots.length === 0) return { ok: false, error: { error: `${gameId} has no game folder and no Poof file area`, status: 404 } };
  for (const { place, root } of roots) {
    const lex = lexicalInside(root, rel);
    if (!lex.ok) return { ok: false, error: { error: lex.error.replace('file area', 'game folder'), status: 400 } };
    dependOnFile(lex.data);
    const realRoot = realDir(root, deps.realDirs), folder = realDir(path.dirname(lex.data), deps.realDirs);
    if (realRoot === null || folder === null) continue;
    let real = path.join(folder, path.basename(lex.data));
    let stat: fs.Stats | undefined;
    try {
      stat = fs.lstatSync(real, { throwIfNoEntry: false });
      if (stat?.isSymbolicLink()) {
        real = fs.realpathSync(real);
        stat = undefined;
      } else if (!stat) continue;
    } catch {
      continue;
    }
    if (!isInside(realRoot, real)) return { ok: false, error: { error: 'the path leaves the game folder (through a link)', status: 400 } };
    stat ??= fs.statSync(real);
    if (!stat.isFile()) continue;
    return { ok: true, data: { abs: real, place, size: stat.size } };
  }
  return { ok: false, error: { error: `no file ${rel} for ${gameId}`, status: 404 } };
}
