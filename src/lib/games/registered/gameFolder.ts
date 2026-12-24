/**
 * Server-only (fs): the folder of a registered game. The ONE set of rules a folder passes to be a game's folder, used
 * when a game is registered (`./registeredGames`) and when the owner points a known one elsewhere (`./moveGame`), and
 * the read of its `pof.game.json`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { GAME_MANIFEST_FILE, parseGameManifest, type GameManifest } from '@pof-std/contracts';
import type { Result } from '@/types/result';
import { isBuiltInGameId } from '@/lib/games/registry';
import { BUILT_IN_GAME_IDS, type GameId } from '@/lib/games/types';
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import { readLaneTextOrNull } from '@/lib/games/laneJson';

type Env = Readonly<Record<string, string | undefined>>;

/**
 * Ids a registered game may not take: a static segment beside `/api/games/[gameId]` (a game with that id would never
 * reach its own routes). None today. Add a segment here in the same change that adds the static route.
 */
export const RESERVED_GAME_IDS: readonly string[] = [];

export interface FolderDeps {
  /** Default `fs.statSync(p).isDirectory()`, false on any error. */
  isDir?: (p: string) => boolean;
  /** File text, or null when absent. Default `fs.readFileSync`; throws for other read errors. */
  readFile?: (p: string) => string | null;
  env?: Env;
  /** The PoF repo root a game may not be registered inside. Default `resolveGamesRoot(env)`. */
  repoRoot?: string;
}

/** `POF_GAME_ROOT_GTAI` for `gtai`. */
export function gameRootEnvVar(id: GameId): string {
  return `POF_GAME_ROOT_${id.toUpperCase().replace(/-/g, '_')}`;
}

/** A comparison key for a folder: resolved, and case-folded where the file system folds case. */
export function rootKey(p: string): string {
  const r = path.resolve(p);
  return process.platform === 'win32' ? r.toLowerCase() : r;
}

/** Is `child` the folder `parent` or inside it? */
function isInside(child: string, parent: string): boolean {
  const rel = path.relative(rootKey(parent), rootKey(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** What a person means by what they typed: no quotes around it (Windows "Copy as path"), the folder of a manifest named itself. */
export function typedFolder(raw: string): string {
  const t = raw.trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  return path.basename(t).toLowerCase() === GAME_MANIFEST_FILE ? path.dirname(t) : t;
}

/**
 * A path that names another computer (`\\\\server\\share`, `//server/share`, `\\\\?\\UNC\\...`). Windows signs in to that
 * server when such a path is only looked at, so this is asked of the text, before any file call. `\\\\?\\C:\\...` is this
 * computer's own drive, and a mapped drive letter is a letter.
 */
export function isNetworkPath(p: string): boolean {
  if (/^[\\/]\?\?[\\/]/.test(p)) return true;
  return /^[\\/]{2}/.test(p) && !/^[\\/]{2}[?][\\/][a-z]:([\\/]|$)/i.test(p);
}

/** Why `root` is not a folder that can be opened. */
function noFolder(root: string): string {
  try {
    if (!fs.statSync(root).isDirectory()) return `${root} is a file, not a folder: give the folder of the game`;
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'EACCES' || code === 'EPERM') return `folder ${root} cannot be opened (${code}): allow your user account to read it, then try again`;
  }
  return `folder ${root} is not on disk`;
}

/** Read and validate `<root>/pof.game.json`. Never throws. */
export function readGameManifestAt(root: string, deps: FolderDeps = {}): Result<GameManifest, string> {
  const isDir = deps.isDir ?? ((p: string) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } });
  if (!isDir(root)) return { ok: false, error: noFolder(root) };
  const file = path.join(root, GAME_MANIFEST_FILE);
  let text: string | null;
  try {
    text = (deps.readFile ?? readLaneTextOrNull)(file);
  } catch (e) {
    return { ok: false, error: `${file} is unreadable: ${(e as Error).message}. Allow your user account to read it, then try again` };
  }
  if (text === null) return { ok: false, error: `no ${GAME_MANIFEST_FILE} in ${root}` };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: `${file} is not JSON: ${(e as Error).message}` };
  }
  const parsed = parseGameManifest(raw);
  if (!parsed.ok) {
    const issues = parsed.issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; ');
    return { ok: false, error: `${file} is not a valid pof.game/1 manifest (${issues})` };
  }
  return { ok: true, data: parsed.value };
}

/** Every rule a typed folder passes before it can be a game's: the folder, resolved, and its manifest. */
export function checkGameFolder(root: unknown, deps: FolderDeps = {}): Result<{ abs: string; manifest: GameManifest }, string> {
  if (typeof root !== 'string' || typedFolder(root) === '') return { ok: false, error: 'root must be a non-empty string: the absolute path of the game folder' };
  const typed = typedFolder(root);
  if (isNetworkPath(typed)) {
    return { ok: false, error: `${typed} is a network path, which Poof does not open. Connect that share as a drive letter (in Explorer: "Map network drive") or copy the game to this computer, then give that folder` };
  }
  if (!path.isAbsolute(typed)) return { ok: false, error: `root ${typed} is not an absolute path: give the whole path, from the drive or from /` };
  const abs = path.resolve(typed);
  const repoRoot = deps.repoRoot ?? resolveGamesRoot(deps.env ?? process.env);
  if (isInside(abs, repoRoot)) {
    return { ok: false, error: `${abs} is inside the PoF repo (${path.resolve(repoRoot)}); a game lives in its own repo` };
  }
  const manifest = readGameManifestAt(abs, deps);
  if (!manifest.ok) {
    const missing = manifest.error.startsWith(`no ${GAME_MANIFEST_FILE}`);
    return missing
      ? { ok: false, error: `${manifest.error}. Give the folder that has that file at its top, or ask the agent that works on the game to write one (docs/agents/bring-a-game-into-poof.md)` }
      : manifest;
  }
  const id = manifest.data.id;
  if (isBuiltInGameId(id)) {
    return { ok: false, error: `"${id}" is a built-in game id (${BUILT_IN_GAME_IDS.join(', ')}); a folder cannot register or shadow it` };
  }
  if (RESERVED_GAME_IDS.includes(id)) return { ok: false, error: `"${id}" is a reserved id (an /api/games route segment); pick another id` };
  return { ok: true, data: { abs, manifest: manifest.data } };
}
