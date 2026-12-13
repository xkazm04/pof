/**
 * `POST /api/studio/[gameId]/threads/[slug]/control` `StudioControl { action, cardId? }` — the owner's controls.
 * Operator only AND behind the human gate (every action is the owner's). Actions:
 *  - `stop`          abort the live turn, restore the board to before the turn, run the fence (threadRunner)
 *  - `clear-breach`  a breached thread back to idle (threadRunner)
 *  - `close`         remove the worktree, keep the branch; refused while a turn runs (threadStore)
 *  - `undo` / `remove-card` / `pin` / `unpin`  board host actions (boardStore `applyOwnerControl`)
 * Spark game-cockpit Phase B.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, readJsonObject } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { getGame, isGameId } from '@/lib/games/registry';
import { gateRefusal } from '@/lib/voice/gate';
import { STUDIO_SLUG, type StudioControl } from '@/lib/studio/studioTypes';
import { applyOwnerControl } from '@/lib/studio/boardStore';
import { closeThread, getThreadRow, toThreadView } from '@/lib/studio/threadStore';
import { clearBreach, stopTurn } from '@/lib/studio/threadRunner';

type Ctx = { params: Promise<{ gameId: string; slug: string }> };

const ACTIONS: readonly StudioControl['action'][] = ['stop', 'undo', 'remove-card', 'pin', 'unpin', 'clear-breach', 'close'];
const CARD_ID = /^[A-Za-z0-9_-]{1,64}$/;

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const { gameId, slug } = await ctx.params;
    if (!isGameId(gameId)) return apiError('Unknown game', 404);
    if (!getGame(gameId).studio) return apiError(`${gameId} has no Studio (GameDef.studio is not declared)`, 404);
    if (!STUDIO_SLUG.test(slug)) return apiError('slug is not a Studio slug', 400);
    const refusal = gateRefusal(req.headers);
    if (refusal) return apiError(refusal.replace(/verdicts and casting are set/g, 'Studio controls are used').replace(/Voice room/g, 'Studio'), 403);
    const body = await readJsonObject(req);
    if (!body.ok) return body.error;
    const action = body.data.action;
    if (typeof action !== 'string' || !(ACTIONS as readonly string[]).includes(action)) {
      return apiError(`action must be one of ${ACTIONS.join(', ')}`, 400);
    }
    const cardId = body.data.cardId;
    if (cardId !== undefined && (typeof cardId !== 'string' || !CARD_ID.test(cardId))) return apiError('cardId is not a card id', 400);
    if (!getThreadRow(gameId, slug)) return apiError(`no thread ${slug} for ${gameId}`, 404);

    const a = action as StudioControl['action'];
    if (a === 'stop') {
      const r = await stopTurn(gameId, slug);
      if (!r.ok) return apiError(r.error.reason, r.error.status);
      return apiSuccess({ action: a, rolledBack: r.data.rolledBack, thread: threadOf(gameId, slug) });
    }
    if (a === 'clear-breach') {
      const r = clearBreach(gameId, slug);
      if (!r.ok) return apiError(r.error.reason, r.error.status);
      return apiSuccess({ action: a, thread: toThreadView(r.data) });
    }
    if (a === 'close') {
      const r = await closeThread(gameId, slug);
      if (!r.ok) return apiError(r.error.reason, r.error.status);
      return apiSuccess({ action: a, thread: toThreadView(r.data) });
    }
    if ((a === 'remove-card' || a === 'pin' || a === 'unpin') && !cardId) return apiError(`${a} needs a cardId`, 400);
    const r = applyOwnerControl(gameId, slug, { action: a, ...(typeof cardId === 'string' ? { cardId } : {}) });
    if (!r.ok) return apiError(r.reason, 409, { refusal: r.refusal });
    return apiSuccess({ action: a, board: r.board, ...(r.op ? { op: r.op } : {}) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio control POST failed', 500);
  }
}

function threadOf(gameId: string, slug: string) {
  const row = getThreadRow(gameId, slug);
  return row ? toThreadView(row) : undefined;
}
