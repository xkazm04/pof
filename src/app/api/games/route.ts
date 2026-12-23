/**
 * `/api/games` — the games list as data (WP-H1).
 *
 *  - `GET`  → `{ games: GameSummary[] }`: the built-in games, then every registered game. A registered game whose
 *    folder or `pof.game.json` is missing or invalid is listed with `problem` (never dropped). Read-only.
 *  - `POST { root }` → registers the folder holding `pof.game.json` (`registerGame`). Operator-guarded like every
 *    other write. A refusal is 400 with its reason; a repeat registration of the same folder is 200
 *    `{ game, created: false }`, a new one 201 `{ game, created: true }`.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, readJsonObject, withRoute } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { listGameSummaries } from '@/lib/games/gameList';
import { registerGame } from '@/lib/games/registered/registeredGames';
import type { GamesList } from '@/lib/games/gameSummary';

export const GET = withRoute(async () => apiSuccess<GamesList>({ games: listGameSummaries() }), 'Unable to list games');

export const POST = withRoute(async (req: NextRequest) => {
  const denied = requireOperator(req);
  if (denied) return denied;
  const body = await readJsonObject(req);
  if (!body.ok) return body.error;
  const r = registerGame(body.data.root);
  if (!r.ok) return apiError(r.error, 400);
  return apiSuccess(r.data, r.data.created ? 201 : 200);
}, 'Unable to register the game');
