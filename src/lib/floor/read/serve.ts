/**
 * Server-only: how every Floor Plan read route answers. The route names its read-model schema and a builder; the
 * builder's value is parsed against the schema before it leaves, and a failing parse is an error (500, with the
 * issues), never a partial page. Envelope `apiSuccess` / `apiError` (`src/lib/api-utils.ts`).
 *
 *  - builder returns `{ ok: true, data }`  -> 200 with the parsed model (or `null` when the route allows it);
 *  - builder returns `{ ok: false, error }` -> that status (404 no such room / page, 500 a broken source).
 *
 * Every 500 is also one line in the server's log: a page read while nobody looks would otherwise leave no trace.
 *
 * Speed: with `memo` (one `createFloorMemo()` per route module) a 200 is kept and reused while nothing it read has
 * changed (`./memo`, `./deps`); every 200 carries a weak `ETag` over its content (the read instant left out), and a
 * request that names it (`If-None-Match`) gets a 304. `Server-Timing` says what the answer cost and whether it was
 * reused. A builder must read files through `door` / `places` (or name them, `dependOnFile`) for the reuse to see them.
 */
import type { z } from 'zod';
import { apiError } from '@/lib/api-utils';
import { logger } from '@/lib/logger';
import type { Result } from '@/types/result';
import { parseWith } from '@/lib/floor/door';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { gameRootFor } from '@/lib/games/gameRoot';
import { isWellFormedGameId } from '@/lib/games/types';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import { dbBase, tracked, type Deps } from './deps';
import { floorGame, type FloorError, type FloorGame, type FloorGameOpts } from './game';
import { primeHistory } from './gameHistory';
import { inboxDue, tagOf, type Answer, type FloorMemo } from './memo';

export type FloorBuild<T> = (game: FloorGame) => Result<T | null, FloorError> | Promise<Result<T | null, FloorError>>;

export interface ServeOpts {
  /** null is a valid answer (lore, theme); otherwise null is 404. */
  nullable?: boolean;
  game?: FloorGameOpts;
  memo?: FloorMemo;
  /** The request: its `If-None-Match` is honoured. */
  req?: { headers: { get(name: string): string | null } };
  /** More headers of a 200 or 304, from the built model (never the memo's business: read per request). */
  headers?: () => Record<string, string>;
}

/** The state a kept answer is valid for, or undefined when this request must build. */
function memoKey(gameId: string, now: Date): string | undefined {
  if (!isWellFormedGameId(gameId)) return undefined;
  const def = resolveGame(gameId);
  if (!def.ok) return undefined;
  const db = getStatusDb();
  if (inboxDue(db, gameId, now)) return undefined;
  return `${dbBase(db)}|${gameRootFor(gameId) ?? ''}|${JSON.stringify(def.data)}`;
}

function answer(a: Answer, now: Date, started: number, how: string, opts: ServeOpts): Response {
  const headers: Record<string, string> = {
    ETag: a.tag, 'Cache-Control': 'private, no-cache', 'Server-Timing': `floor;desc="${how}";dur=${(performance.now() - started).toFixed(1)}`,
    ...opts.headers?.(),
  };
  const asked = opts.req?.headers.get('if-none-match');
  if (asked && asked.split(',').some((t) => t.trim() === a.tag)) return new Response(null, { status: 304, headers });
  const at = now.toISOString();
  return new Response(a.at === at ? a.text : a.text.replaceAll(a.at, at), { status: 200, headers: { ...headers, 'Content-Type': 'application/json' } });
}

/** A refusal; a 500 is the server's own failure and is logged with the read and the game it was for. */
function refused(error: string, status: number, what: string, gameId: string): Response {
  if (status >= 500) logger.error(`[floor] ${what} for ${gameId}: ${error}`);
  return apiError(error, status);
}

/** Build (or reuse), check against the schema, answer. */
export async function serveFloor<T>(gameId: string, what: string, schema: z.ZodType<T>, build: FloorBuild<T>, opts: ServeOpts = {}): Promise<Response> {
  const started = performance.now();
  try {
    const now = opts.game?.now ?? new Date();
    // A test's own database, root or snapshot is outside what the key can see.
    const own = opts.game && (opts.game.db !== undefined || opts.game.root !== undefined);
    const memo = own ? undefined : opts.memo;
    const name = `${gameId}\u0000${what}`;
    const key = memo ? memoKey(gameId, now) : undefined;
    if (memo && key !== undefined) {
      const hit = memo.get(name, key);
      if (hit) return answer(hit, now, started, 'kept', opts);
    }
    if (!own) await primeHistory(gameId, now);
    const run = tracked(() => {
      const game = floorGame(gameId, { ...opts.game, now });
      return game.ok ? build(game.data) : game;
    });
    const later = run.value instanceof Promise;
    const built = await run.value;
    if (!built.ok) return refused(built.error.error, built.error.status, what, gameId);
    if (built.data === null && !opts.nullable) return apiError(`no ${what} for ${gameId}`, 404);
    let data: T | null = null;
    if (built.data !== null) {
      const checked = parseWith(schema, built.data);
      if (!checked.ok) return refused(`the ${what} read model for ${gameId} failed its schema: ${checked.error}`, 500, what, gameId);
      data = checked.data;
    }
    const text = JSON.stringify({ success: true, data });
    const at = now.toISOString();
    const made: Answer = { text, at, tag: tagOf(text, at) };
    // What an awaited builder read after its first await was not seen, so only a synchronous build is kept.
    if (memo && key !== undefined && !later) memo.set(name, key, made, run.deps satisfies Deps);
    return answer(made, now, started, 'built', opts);
  } catch (e) {
    return refused(e instanceof Error ? `${what} read failed: ${e.message}` : `${what} read failed`, 500, what, gameId);
  }
}

/** Shorthands for builders. */
export const found = <T>(data: T | null): Result<T | null, FloorError> => ({ ok: true, data });
export const failed = (error: string, status: FloorError['status'] = 500): Result<never, FloorError> => ({ ok: false, error: { error, status } });
