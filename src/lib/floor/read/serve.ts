/**
 * Server-only: how every Floor Plan read route answers. The route names its read-model schema and a builder; the
 * builder's value is parsed against the schema before it leaves, and a failing parse is an error (500, with the
 * issues), never a partial page. Envelope `apiSuccess` / `apiError` (`src/lib/api-utils.ts`).
 *
 *  - builder returns `{ ok: true, data }`  -> 200 with the parsed model (or `null` when the route allows it);
 *  - builder returns `{ ok: false, error }` -> that status (404 no such room / page, 500 a broken source).
 */
import type { z } from 'zod';
import { apiError, apiSuccess } from '@/lib/api-utils';
import type { Result } from '@/types/result';
import { parseWith } from '@/lib/floor/door';
import { floorGame, type FloorError, type FloorGame, type FloorGameOpts } from './game';

export type FloorBuild<T> = (game: FloorGame) => Result<T | null, FloorError> | Promise<Result<T | null, FloorError>>;

/** Build, check against the schema, answer. `nullable`: null is a valid answer (lore, theme); otherwise null is 404. */
export async function serveFloor<T>(
  gameId: string, what: string, schema: z.ZodType<T>, build: FloorBuild<T>,
  opts: { nullable?: boolean; game?: FloorGameOpts } = {},
): Promise<Response> {
  try {
    const game = floorGame(gameId, opts.game);
    if (!game.ok) return apiError(game.error.error, game.error.status);
    const built = await build(game.data);
    if (!built.ok) return apiError(built.error.error, built.error.status);
    if (built.data === null) return opts.nullable ? apiSuccess(null) : apiError(`no ${what} for ${gameId}`, 404);
    const checked = parseWith(schema, built.data);
    if (!checked.ok) return apiError(`the ${what} read model for ${gameId} failed its schema: ${checked.error}`, 500);
    return apiSuccess(checked.data);
  } catch (e) {
    return apiError(e instanceof Error ? `${what} read failed: ${e.message}` : `${what} read failed`, 500);
  }
}

/** Shorthands for builders. */
export const found = <T>(data: T | null): Result<T | null, FloorError> => ({ ok: true, data });
export const failed = (error: string, status: FloorError['status'] = 500): Result<never, FloorError> => ({ ok: false, error: { error, status } });
