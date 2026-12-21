/**
 * Server-only (fs + SQLite): games registered as DATA (WP-H1). A game is registered by pointing PoF at a folder
 * holding `pof.game.json` (`pof.game/1`, parsed by `@pof-std/contracts`). PoF stores only `(id, root, added_at)`
 * (`registeredDb.ts`); the manifest is re-read on every resolve, so the game's repo stays the truth.
 *
 * Refusals (each a `Result` error naming the reason, never a throw):
 *  - a root that is not an absolute path, is not on disk, or lies inside the PoF repo (a game lives in its own repo);
 *  - a missing, unparseable or invalid manifest;
 *  - a manifest `id` that is a built-in game (`pof`, `gtai`) or a reserved route segment (`RESERVED_GAME_IDS`);
 *  - a folder already registered under another id, or an id already registered from another folder.
 * Registering the same folder with the same id again is a no-op success (`created: false`).
 *
 * Listing never drops and never throws: a registered folder that is gone, or whose manifest broke or changed its
 * id, is listed with a `problem`.
 */
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { EVIDENCE_DIR, GAME_MANIFEST_FILE, evidenceDirOf, parseGameManifest, type GameManifest } from '@pof-std/contracts';
import type { Result } from '@/types/result';
import { builtInGame, isBuiltInGameId } from '@/lib/games/registry';
import { BUILT_IN_GAME_IDS, isWellFormedGameId, type GameDef, type GameId } from '@/lib/games/types';
import { builtInSummaries, summaryOf, type GameSummary } from '@/lib/games/gameSummary';
import { resolveGamesRoot } from '@/lib/games/intake/files';
import { toGameDef } from './toGameDef';
import {
  getRegisteredGamesDb, insertRegisteredRow, listRegisteredRows, registeredRowById, type RegisteredGameRow,
} from './registeredDb';

type Env = Readonly<Record<string, string | undefined>>;

/**
 * Ids a registered game may not take: a static segment beside `/api/games/[gameId]` (a game with that id would never
 * reach its own routes). None today: `blueprint` was reserved for `/api/games/blueprint/**`, which retired with the
 * built-in Blueprint cockpit (2026-12-21). Add a segment here in the same change that adds the static route.
 */
export const RESERVED_GAME_IDS: readonly string[] = [];

export interface RegisteredGamesDeps {
  /** Default `getRegisteredGamesDb()` (the shared connection + this table's schema). */
  db?: Database.Database;
  /** Default `fs.statSync(p).isDirectory()`, false on any error. */
  isDir?: (p: string) => boolean;
  /** File text, or null when absent. Default `fs.readFileSync`; throws for other read errors. */
  readFile?: (p: string) => string | null;
  now?: () => Date;
  env?: Env;
  /** The PoF repo root a game may not be registered inside. Default `resolveGamesRoot(env)`. */
  repoRoot?: string;
}

/** A registered game that resolves: its row, its manifest and the `GameDef` built from it. */
export interface RegisteredGame {
  id: GameId;
  root: string;
  addedAt: string;
  manifest: GameManifest;
  game: GameDef;
}

export type RegisteredEntry =
  | { ok: true; id: GameId; root: string; addedAt: string; registered: RegisteredGame }
  | { ok: false; id: GameId; root: string; addedAt: string; problem: string };

const dbOf = (deps: RegisteredGamesDeps) => deps.db ?? getRegisteredGamesDb();

function isDirDefault(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function readFileDefault(p: string): string | null {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

/** A comparison key for a folder: resolved, and case-folded where the file system folds case. */
function rootKey(p: string): string {
  const r = path.resolve(p);
  return process.platform === 'win32' ? r.toLowerCase() : r;
}

/** Is `child` the folder `parent` or inside it? */
function isInside(child: string, parent: string): boolean {
  const rel = path.relative(rootKey(parent), rootKey(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** Read and validate `<root>/pof.game.json`. Never throws. */
export function readGameManifestAt(root: string, deps: RegisteredGamesDeps = {}): Result<GameManifest, string> {
  if (!(deps.isDir ?? isDirDefault)(root)) return { ok: false, error: `folder ${root} is not on disk` };
  const file = path.join(root, GAME_MANIFEST_FILE);
  let text: string | null;
  try {
    text = (deps.readFile ?? readFileDefault)(file);
  } catch (e) {
    return { ok: false, error: `${file} is unreadable: ${(e as Error).message}` };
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

function entryOf(row: RegisteredGameRow, deps: RegisteredGamesDeps): RegisteredEntry {
  const base = { id: row.id, root: row.root, addedAt: row.added_at };
  const manifest = readGameManifestAt(row.root, deps);
  if (!manifest.ok) return { ...base, ok: false, problem: manifest.error };
  if (manifest.data.id !== row.id) {
    return { ...base, ok: false, problem: `${GAME_MANIFEST_FILE} in ${row.root} now names id "${manifest.data.id}", but the folder was registered as "${row.id}"` };
  }
  return { ...base, ok: true, registered: { ...base, manifest: manifest.data, game: toGameDef(manifest.data, row.root) } };
}

/** Every registered game, in registration order, each resolved or carrying its problem. Never throws for a bad folder. */
export function listRegisteredGames(deps: RegisteredGamesDeps = {}): RegisteredEntry[] {
  return listRegisteredRows(dbOf(deps)).map((row) => entryOf(row, deps));
}

/** One registered game, or why it does not resolve (not registered, folder gone, manifest broken). */
export function resolveRegisteredGame(id: string, deps: RegisteredGamesDeps = {}): Result<RegisteredGame, string> {
  if (!isWellFormedGameId(id) || isBuiltInGameId(id)) return { ok: false, error: `"${id}" is not a registered game` };
  const row = registeredRowById(dbOf(deps), id);
  if (!row) return { ok: false, error: `"${id}" is not a registered game` };
  const entry = entryOf(row, deps);
  return entry.ok ? { ok: true, data: entry.registered } : { ok: false, error: entry.problem };
}

/** The server's `getGame`: a built-in game from code, else a registered game from its manifest. */
export function resolveGame(id: string, deps: RegisteredGamesDeps = {}): Result<GameDef, string> {
  const builtIn = builtInGame(id);
  if (builtIn) return { ok: true, data: builtIn };
  const reg = resolveRegisteredGame(id, deps);
  return reg.ok ? { ok: true, data: reg.data.game } : reg;
}

/** The game-root-relative evidence folder of a game: a registered manifest's `evidenceDir`, else `build/evidence`. */
export function evidenceDirForGame(id: string, deps: RegisteredGamesDeps = {}): string {
  if (isBuiltInGameId(id)) return EVIDENCE_DIR;
  const reg = resolveRegisteredGame(id, deps);
  return reg.ok ? evidenceDirOf(reg.data.manifest) : EVIDENCE_DIR;
}

/** The root a registered game was registered from, or null (not registered / a built-in). No manifest read. */
export function registeredRootOf(id: string, deps: RegisteredGamesDeps = {}): string | null {
  if (!isWellFormedGameId(id) || isBuiltInGameId(id)) return null;
  return registeredRowById(dbOf(deps), id)?.root ?? null;
}

/** `GET /api/games`: the built-in games, then every registered game (a broken one with its `problem`). */
export function listGameSummaries(deps: RegisteredGamesDeps = {}): GameSummary[] {
  const registered = listRegisteredGames(deps).map((e): GameSummary => (e.ok
    ? summaryOf(e.registered.game, false, e.root)
    : { id: e.id, title: e.id, engine: { kind: 'undecided' }, builtIn: false, root: e.root, problem: e.problem }));
  return [...builtInSummaries(), ...registered];
}

export interface RegisterOutcome {
  game: GameSummary;
  /** False when this folder was already registered under this id (a repeat registration changes nothing). */
  created: boolean;
}

/** Register the game whose `pof.game.json` sits in `root`. Every refusal names its reason. */
export function registerGame(root: unknown, deps: RegisteredGamesDeps = {}): Result<RegisterOutcome, string> {
  if (typeof root !== 'string' || root.trim() === '') return { ok: false, error: 'root must be a non-empty string: the absolute path of the game folder' };
  if (!path.isAbsolute(root.trim())) return { ok: false, error: `root ${root} is not an absolute path` };
  const abs = path.resolve(root.trim());
  const repoRoot = deps.repoRoot ?? resolveGamesRoot(deps.env ?? process.env);
  if (isInside(abs, repoRoot)) {
    return { ok: false, error: `${abs} is inside the PoF repo (${path.resolve(repoRoot)}); a game lives in its own repo` };
  }
  const manifest = readGameManifestAt(abs, deps);
  if (!manifest.ok) return manifest;
  const id = manifest.data.id;
  if (isBuiltInGameId(id)) {
    return { ok: false, error: `"${id}" is a built-in game id (${BUILT_IN_GAME_IDS.join(', ')}); a folder cannot register or shadow it` };
  }
  if (RESERVED_GAME_IDS.includes(id)) return { ok: false, error: `"${id}" is a reserved id (an /api/games route segment); pick another id` };

  const db = dbOf(deps);
  const rows = listRegisteredRows(db);
  const sameRoot = rows.find((r) => rootKey(r.root) === rootKey(abs));
  if (sameRoot && sameRoot.id !== id) {
    return { ok: false, error: `${abs} is already registered as "${sameRoot.id}"; its manifest now names "${id}"` };
  }
  const sameId = rows.find((r) => r.id === id);
  if (sameId && rootKey(sameId.root) !== rootKey(abs)) {
    return { ok: false, error: `game id "${id}" is already registered from ${sameId.root}` };
  }
  const game = toGameDef(manifest.data, abs);
  if (sameRoot) return { ok: true, data: { game: summaryOf(game, false, sameRoot.root), created: false } };
  insertRegisteredRow(db, { id, root: abs, added_at: (deps.now ?? (() => new Date()))().toISOString() });
  return { ok: true, data: { game: summaryOf(game, false, abs), created: true } };
}
