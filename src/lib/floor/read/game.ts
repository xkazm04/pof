/**
 * Server-only: one game as the Floor Plan read models see it. Every read model starts from `floorGame(id)`:
 * the game resolved (built-in or registered), its root on disk, its status snapshot (or null when nothing was ever
 * written for it), the shared DB and the read instant.
 *
 * `dataIds`: a registered game and a built-in game bound to the same repo folder are one game with two ids (RTAI is
 * registered as `rtai` from the folder the built-in `gtai` points at); the voice, quest and combat stores are keyed by
 * the built-in id, so a reader asks for every id in `dataIds`. Derived from the roots, never a hard-coded pair.
 */
import path from 'node:path';
import type Database from 'better-sqlite3';
import type { StatusSnapshot } from '@pof-std/contracts';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { gameRootEnvVar, gameRootFor } from '@/lib/games/gameRoot';
import { BUILT_IN_GAME_IDS, isWellFormedGameId, type GameDef } from '@/lib/games/types';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import type { Result } from '@/types/result';
import { dependOn, inherit, tracked, type Deps } from './deps';

export interface FloorGame {
  id: string;
  def: GameDef;
  root: string | null;
  snapshot: StatusSnapshot | null;
  db: Database.Database;
  now: Date;
  /** This id first, then every built-in id bound to the same folder. */
  dataIds: string[];
  /** Tests: the root, database or snapshot was given, so nothing built from it is kept across requests. */
  injected?: boolean;
}

export interface FloorGameOpts {
  net?: boolean;
  db?: Database.Database;
  now?: Date;
  /** Tests: skip the root lookups. */
  root?: string | null;
  /** Tests: a snapshot to use instead of `buildSnapshot`. */
  snapshot?: StatusSnapshot | null;
}

export type FloorError = { error: string; status: 400 | 404 | 500 };

const norm = (p: string) => path.resolve(p).toLowerCase();

const stoodOn = new WeakMap<FloorGame, Deps>();

/** What the game itself (its snapshot, its folder) was read from. */
export const gameDeps = (game: FloorGame): Deps => stoodOn.get(game) ?? new Map();

export function floorGame(gameId: string, opts: FloorGameOpts = {}): Result<FloorGame, FloorError> {
  const { value, deps } = tracked(() => readGame(gameId, opts));
  if (value.ok) stoodOn.set(value.data, deps);
  return value;
}

function readGame(gameId: string, opts: FloorGameOpts): Result<FloorGame, FloorError> {
  if (!isWellFormedGameId(gameId)) return { ok: false, error: { error: 'Unknown game', status: 404 } };
  if (opts.net) {
    for (const id of new Set([gameId, ...BUILT_IN_GAME_IDS])) {
      const variable = gameRootEnvVar(id);
      dependOn('root-env:' + id, () => process.env[variable] ?? '');
    }
  }
  const game = resolveGame(gameId, { readOnly: opts.net });
  if (!game.ok) return { ok: false, error: { error: game.error, status: 404 } };
  const db = opts.db ?? getStatusDb();
  const now = opts.now ?? new Date();
  const root = opts.root === undefined ? gameRootFor(gameId) : opts.root;
  // `files: false`: no page reads `snapshot.assets`, and the pages that count files look for them once themselves.
  const snapshot = opts.snapshot === undefined ? buildSnapshot(gameId, now, { files: false, net: opts.net, ...(opts.db ? { db } : {}) }) : opts.snapshot;
  const dataIds = [gameId];
  if (root && opts.root === undefined) {
    for (const other of BUILT_IN_GAME_IDS) {
      if (other === gameId) continue;
      const r = gameRootFor(other);
      if (r && norm(r) === norm(root)) dataIds.push(other);
    }
  }
  return { ok: true, data: { id: gameId, def: game.data, root, snapshot, db, now, dataIds, ...(opts.db || opts.root !== undefined || opts.snapshot ? { injected: true } : {}) } };
}

const reads = new WeakMap<FloorGame, Map<string, { value: unknown; deps: Deps }>>();

/**
 * One value per read (`FloorGame` is one request): a source several builders ask for is read once for all of them, and
 * every asker inherits what it was read from.
 */
export function perRead<T>(game: FloorGame, key: string, read: () => T): T {
  let seen = reads.get(game);
  if (!seen) reads.set(game, (seen = new Map()));
  let had = seen.get(key);
  if (!had) seen.set(key, (had = tracked(read)));
  inherit(had.deps);
  return had.value as T;
}

/** `?, ?, ?` for an `IN (...)` over `ids`. */
export const marks = (ids: readonly unknown[]): string => ids.map(() => '?').join(', ');

/** True when the DB holds a table of that name (a store a game never used may not exist on an old DB). */
export function hasTable(db: Database.Database, name: string): boolean {
  return db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;
}
