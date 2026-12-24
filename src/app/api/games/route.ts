/**
 * `/api/games` — the games list as data (WP-H1).
 *
 *  - `GET`  → `{ games: GameSummary[] }`: the built-in games, then every registered game. A registered game whose
 *    folder or `pof.game.json` is missing or invalid is listed with `problem` (never dropped). Read-only.
 *  - `POST { root }` → registers the folder holding `pof.game.json` (`registerGame`). Operator-guarded like every
 *    other write. A refusal is 400 with its reason; a repeat registration of the same folder is 200
 *    `{ game, created: false }`, a new one 201 `{ game, created: true }`.
 *  - `PATCH { root, id?, confirm? }` → the owner points a known game at another folder (`moveGame`). HUMAN GATED like
 *    an owner action (page token in `x-poof-gate`): an agent is refused 403 and told what to ask the owner. Without
 *    `confirm: true` nothing changes and `says` tells what would.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, readJsonObject, withRoute } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { statusGateRefusal } from '@/lib/game-status/gate';
import { publishStatusChanged } from '@/lib/game-status/events';
import { isBrowserFetch } from '@/lib/voice/gate';
import { listGameSummaries } from '@/lib/games/gameList';
import { agentMoveRefusal, moveGame } from '@/lib/games/registered/moveGame';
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

export const PATCH = withRoute(async (req: NextRequest) => {
  const refusal = statusGateRefusal(req.headers);
  const body = await readJsonObject(req);
  if (refusal) return apiError(isBrowserFetch(req.headers) ? refusal : agentMoveRefusal(body.ok ? body.data.id : undefined), 403);
  if (!body.ok) return body.error;
  const r = moveGame({ root: body.data.root, id: body.data.id, confirm: body.data.confirm });
  if (!r.ok) return apiError(r.error, 400);
  // Open pages of this game read it again.
  if (r.data.moved) publishStatusChanged(r.data.id, new Date().toISOString());
  return apiSuccess(r.data);
}, 'Unable to move the game');
