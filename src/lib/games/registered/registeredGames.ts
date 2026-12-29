/**
 * Server-only (fs + SQLite): games registered as DATA (WP-H1). A game is registered by pointing PoF at a folder
 * holding `pof.game.json` (`pof.game/1`, parsed by `@pof-std/contracts`). PoF stores only `(id, root, added_at)`
 * (`registeredDb.ts`); the manifest is re-read on every resolve, so the game's repo stays the truth.
 *
 * Refusals (each a `Result` error naming the reason, never a throw): what `checkGameFolder` (`./gameFolder`) refuses,
 * a folder already registered under another id, and an id already registered from another folder (only the owner moves
 * a game: `./moveGame`).
 * Registering the same folder with the same id again is a no-op success (`created: false`).
 *
 * Listing never drops and never throws: a registered folder that is gone, or whose manifest broke or changed its
 * id, is listed with a `problem`.
 */
import path from 'node:path';
import { dependOnFile } from '@/lib/floor/read/deps';
import type Database from 'better-sqlite3';
import { EVIDENCE_DIR, GAME_MANIFEST_FILE, evidenceDirOf, type GameManifest } from '@pof-std/contracts';
import type { Result } from '@/types/result';
import { builtInGame, isBuiltInGameId } from '@/lib/games/registry';
import { isWellFormedGameId, type GameDef, type GameId } from '@/lib/games/types';
import { summaryOf, type GameSummary } from '@/lib/games/gameSummary';
import { checkGameFolder, gameRootEnvVar, readGameManifestAt, rootKey, type FolderDeps } from './gameFolder';
import { toGameDef } from './toGameDef';
import {
  getRegisteredGamesDb, insertRegisteredRow, listRegisteredRows, registeredRowById, retitleRegisteredRow, type RegisteredGameRow,
} from './registeredDb';

export { RESERVED_GAME_IDS, readGameManifestAt, rootKey } from './gameFolder';

export interface RegisteredGamesDeps extends FolderDeps {
  /** Default `getRegisteredGamesDb()` (the shared connection + this table's schema). */
  db?: Database.Database;
  now?: () => Date;
  readOnly?: boolean;
}

/** A registered game that resolves: its row, its manifest and the `GameDef` built from it. */
export interface RegisteredGame {
  id: GameId;
  root: string;
  addedAt: string;
  title: string;
  manifest: GameManifest;
  game: GameDef;
}

export type RegisteredEntry =
  | { ok: true; id: GameId; root: string; addedAt: string; title: string; registered: RegisteredGame }
  | { ok: false; id: GameId; root: string; addedAt: string; title?: string; problem: string };

const dbOf = (deps: RegisteredGamesDeps) => deps.db ?? getRegisteredGamesDb();

/** A game is read from `POF_GAME_ROOT_<ID>` when it is set, else from the folder of its row. */
function entryOf(row: RegisteredGameRow, deps: RegisteredGamesDeps): RegisteredEntry {
  const variable = gameRootEnvVar(row.id);
  const override = (deps.env ?? process.env)[variable]?.trim();
  const root = override ? path.resolve(override) : row.root;
  const base = { id: row.id, root, addedAt: row.added_at, ...(row.title ? { title: row.title } : {}) };
  if (deps.readOnly) dependOnFile(path.join(root, GAME_MANIFEST_FILE));
  const manifest = readGameManifestAt(root, deps);
  if (!manifest.ok) return { ...base, ok: false, problem: override ? `${manifest.error} (the folder is set by ${variable})` : manifest.error };
  if (manifest.data.id !== row.id) {
    return { ...base, ok: false, problem: `${GAME_MANIFEST_FILE} in ${root} now names id "${manifest.data.id}", but the folder was registered as "${row.id}". Put "id": "${row.id}" back in that file; nothing is lost` };
  }
  const { title } = manifest.data;
  if (!deps.readOnly && title !== row.title) retitleRegisteredRow(dbOf(deps), row.id, title);
  return { ...base, title, ok: true, registered: { ...base, title, manifest: manifest.data, game: toGameDef(manifest.data, root) } };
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

export interface RegisterOutcome {
  game: GameSummary;
  /** False when this folder was already registered under this id (a repeat registration changes nothing). */
  created: boolean;
}

/** Register the game whose `pof.game.json` sits in `root`. Every refusal names its reason. */
export function registerGame(root: unknown, deps: RegisteredGamesDeps = {}): Result<RegisterOutcome, string> {
  const checked = checkGameFolder(root, deps);
  if (!checked.ok) return checked;
  const { abs, manifest } = checked.data;
  const id = manifest.id;

  const db = dbOf(deps);
  const rows = listRegisteredRows(db);
  const sameRoot = rows.find((r) => rootKey(r.root) === rootKey(abs));
  if (sameRoot && sameRoot.id !== id) {
    return { ok: false, error: `${abs} is already registered as "${sameRoot.id}"; its manifest now names "${id}". Put "id": "${sameRoot.id}" back in that file; nothing is lost` };
  }
  const sameId = rows.find((r) => r.id === id);
  if (sameId && rootKey(sameId.root) !== rootKey(abs)) {
    return {
      ok: false,
      error: `game id "${id}" is already registered from ${sameId.root}. Nothing is lost: its decisions, records and proofs are kept in Poof under this id, so keep the id in pof.game.json as it is. `
        + `Only the owner can point Poof at another folder: ask them to open Poof, choose "Add a game" and give ${abs}.`,
    };
  }
  const game = toGameDef(manifest, abs);
  if (sameRoot) return { ok: true, data: { game: summaryOf(game, false, sameRoot.root), created: false } };
  insertRegisteredRow(db, { id, root: abs, added_at: (deps.now ?? (() => new Date()))().toISOString(), title: manifest.title });
  return { ok: true, data: { game: summaryOf(game, false, abs), created: true } };
}
