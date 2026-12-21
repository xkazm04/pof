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
import { gameRootFor } from '@/lib/games/gameRoot';
import { BUILT_IN_GAME_IDS, isWellFormedGameId, type GameDef } from '@/lib/games/types';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import type { Result } from '@/types/result';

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
  db?: Database.Database;
  now?: Date;
  /** Tests: skip the root lookups. */
  root?: string | null;
  /** Tests: a snapshot to use instead of `buildSnapshot`. */
  snapshot?: StatusSnapshot | null;
}

export type FloorError = { error: string; status: 400 | 404 | 500 };

const norm = (p: string) => path.resolve(p).toLowerCase();

export function floorGame(gameId: string, opts: FloorGameOpts = {}): Result<FloorGame, FloorError> {
  if (!isWellFormedGameId(gameId)) return { ok: false, error: { error: 'Unknown game', status: 404 } };
  const game = resolveGame(gameId);
  if (!game.ok) return { ok: false, error: { error: game.error, status: 404 } };
  const db = opts.db ?? getStatusDb();
  const now = opts.now ?? new Date();
  const root = opts.root === undefined ? gameRootFor(gameId) : opts.root;
  const snapshot = opts.snapshot === undefined ? buildSnapshot(gameId, now, opts.db ? { db } : {}) : opts.snapshot;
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

const reads = new WeakMap<FloorGame, Map<string, unknown>>();

/** One value per read (`FloorGame` is one request): a source several builders ask for is read once for all of them. */
export function perRead<T>(game: FloorGame, key: string, read: () => T): T {
  let seen = reads.get(game);
  if (!seen) reads.set(game, (seen = new Map()));
  if (!seen.has(key)) seen.set(key, read());
  return seen.get(key) as T;
}

/** `?, ?, ?` for an `IN (...)` over `ids`. */
export const marks = (ids: readonly unknown[]): string => ids.map(() => '?').join(', ');

/** True when the DB holds a table of that name (a store a game never used may not exist on an old DB). */
export function hasTable(db: Database.Database, name: string): boolean {
  return db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;
}
