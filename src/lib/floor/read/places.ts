/**
 * Server-only: where a game's files live for the Floor Plan, and the one resolver every reader and the media route
 * use. Two places, tried in this order:
 *
 *  1. the game root (`gameRootFor`: the game's own repo; theme art, survey captures, concept art);
 *  2. Poof's per-game area `<dir of the DB>/games/<gameId>/` (`~/.pof/games/<id>/` by default; derived clips, survey
 *     captures copied in by an agent, `media/`).
 *
 * A path from outside is checked twice, like `files/image` and the Studio `fileArea`: lexically (relative, no `..`,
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
}

/** The roots to try for a game, game root first; a root not on disk is skipped. */
export function gameFileRoots(gameId: string, deps: PlacesDeps = {}): { place: ResolvedFile['place']; root: string }[] {
  const out: { place: ResolvedFile['place']; root: string }[] = [];
  const root = deps.gameRoot === undefined ? gameRootFor(gameId) : deps.gameRoot;
  if (root) out.push({ place: 'game-root', root });
  const pof = deps.pofDir ?? pofGameDir(gameId);
  dependOnFile(pof);
  if (fs.existsSync(pof)) out.push({ place: 'pof', root: pof });
  return out;
}

/**
 * Resolve `rel` to an existing regular file inside one of the game's two places. `..`, an absolute path and a link that
 * leaves its root are 400; a file in neither place is 404.
 */
export function resolveGameFile(gameId: string, rel: string, deps: PlacesDeps = {}): Result<ResolvedFile, ResolveError> {
  if (typeof rel !== 'string' || rel.trim() === '') return { ok: false, error: { error: 'path is required', status: 400 } };
  const roots = gameFileRoots(gameId, deps);
  if (roots.length === 0) return { ok: false, error: { error: `${gameId} has no game folder and no Poof file area`, status: 404 } };
  for (const { place, root } of roots) {
    const lex = lexicalInside(root, rel);
    if (!lex.ok) return { ok: false, error: { error: lex.error.replace('file area', 'game folder'), status: 400 } };
    dependOnFile(lex.data);
    let real: string;
    let realRoot: string;
    try {
      realRoot = fs.realpathSync(root);
      real = fs.realpathSync(lex.data);
    } catch {
      continue;
    }
    if (!isInside(realRoot, real)) return { ok: false, error: { error: 'the path leaves the game folder (through a link)', status: 400 } };
    const stat = fs.statSync(real);
    if (!stat.isFile()) continue;
    return { ok: true, data: { abs: real, place, size: stat.size } };
  }
  return { ok: false, error: { error: `no file ${rel} for ${gameId}`, status: 404 } };
}
