/**
 * `/api/copies/restore` - HUMAN GATED, and only from the computer Poof runs on: the page token
 * (`@/lib/game-status/gate`) AND a connection from this machine (`@/lib/devices/peer`).
 *
 *  - `GET`    -> a page token, to a browser fetch from this computer. No database is needed for it.
 *  - `POST { name }` -> the copy `name` replaces the database at the next start.
 *  - `POST { startEmpty: true }` -> keeps the empty database made where one was missing.
 *  - `DELETE` -> withdraws a waiting restore.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, readJsonObject, withRoute } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { isThisComputer } from '@/lib/devices/peer';
import { statusGateRefusal } from '@/lib/game-status/gate';
import { isBrowserFetch, mintGateToken } from '@/lib/voice/gate';
import { cancelRestore, requestRestore, startEmpty } from '@/lib/copies/service';

const AWAY = 'A restore can be asked for only on the computer Poof runs on. Nothing was changed.';

/** What the operator guard does not ask: this computer, and a click on the page. */
function awayOrNoClick(req: NextRequest) {
  if (!isThisComputer(req.headers)) return apiError(AWAY, 403);
  const why = statusGateRefusal(req.headers);
  return why ? apiError(why, 403) : null;
}

export const GET = withRoute(async (req: NextRequest) => {
  if (!isThisComputer(req.headers)) return apiError(AWAY, 403);
  if (!isBrowserFetch(req.headers)) return apiError('Human gate: the token is issued only to the Poof page in a browser.', 403);
  return apiSuccess(mintGateToken());
}, 'Unable to give a page token');

export const POST = withRoute(async (req: NextRequest) => {
  const denied = requireOperator(req) ?? awayOrNoClick(req);
  if (denied) return denied;
  const body = await readJsonObject(req);
  if (!body.ok) return body.error;
  const r = body.data.startEmpty === true ? startEmpty() : await requestRestore(body.data.name);
  return r.ok ? apiSuccess(r.data) : apiError(r.error, 400);
}, 'Unable to ask for the restore');

export const DELETE = withRoute(async (req: NextRequest) => {
  const denied = requireOperator(req) ?? awayOrNoClick(req);
  if (denied) return denied;
  const r = cancelRestore();
  return r.ok ? apiSuccess(r.data) : apiError(r.error, 409);
}, 'Unable to withdraw the restore');
