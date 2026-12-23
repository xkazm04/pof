/**
 * `GET /api/games/[gameId]/status/inbox?state=pending` - the owner's clicks waiting for the agent (`requireOperator`),
 * oldest first, as `InboxItem`s (`@pof-std/contracts`). `state` is optional (`pending | applied | expired | failed`).
 * Overdue pending items are expired first (a write), so the list never offers a click that has run out.
 *
 * Without a state, or with `pending`, it is everything the owner did that waits for the agent: `items` (clicks and
 * thoughts) and `studio` (requests and notices, `@/lib/decision-studio/ownerWaiting`), with `hasStatus`; a click that
 * was a Studio pick carries `payload.pick` (the option, the notes, its files: `ownerPick`). An id Poof
 * does not know is refused (404), never an empty inbox. Reading settles nothing.
 */
import type { NextRequest } from 'next/server';
import { InboxStateSchema, type InboxItem } from '@pof-std/contracts';
import { requireOperator } from '@/lib/api-auth';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { looseObject } from '@/lib/floor/door';
import { pickDetail } from '@/lib/decision-studio/ownerPick';
import { listStudioWaiting } from '@/lib/decision-studio/ownerWaiting';
import { unknownGame } from '@/lib/game-status/gameRefusal';
import { hasStatus } from '@/lib/game-status/snapshot';
import { isWellFormedGameId } from '@/lib/games/types';
import { expireInbox, listInbox } from '@/lib/game-status/writes';
import type { InboxRow } from '@/lib/game-status/statusDb';

type Ctx = { params: Promise<{ gameId: string }> };

/** The click's details; a damaged row says so instead of failing the whole list. */
const payloadOf = (r: InboxRow): Record<string, unknown> => looseObject(r.payload_json) ?? { unreadable: true };

function toItem(r: InboxRow): InboxItem {
  return {
    id: r.id, gameId: r.game_id, createdAt: r.created_at, kind: r.kind as InboxItem['kind'],
    ...(r.dimension ? { dimension: r.dimension } : {}),
    ...(r.problem_id ? { problemId: r.problem_id } : {}),
    payload: payloadOf(r),
    state: r.state as InboxItem['state'], expiresAt: r.expires_at,
    ...(r.settled_at ? { settledAt: r.settled_at } : {}),
    ...(r.settled_note ? { settledNote: r.settled_note } : {}),
  };
}

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const { gameId } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const unknown = unknownGame(gameId);
    if (unknown) return apiError(unknown, 404);
    const raw = new URL(req.url).searchParams.get('state');
    let state: string | undefined;
    if (raw !== null) {
      const s = InboxStateSchema.safeParse(raw);
      if (!s.success) return apiError(`state must be one of: ${InboxStateSchema.options.join(', ')}`, 400);
      state = s.data;
    }
    const exp = expireInbox(new Date(), { gameId });
    if (!exp.ok) return apiError(exp.error, exp.status);
    const items = listInbox(gameId, state).map(toItem);
    if (state !== undefined && state !== 'pending') return apiSuccess({ items });
    const picked = items.map((i) => {
      const pick = pickDetail(gameId, i.id);
      return pick ? { ...i, payload: { ...i.payload, pick } } : i;
    });
    return apiSuccess({ items: picked, studio: listStudioWaiting(gameId), hasStatus: hasStatus(gameId) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'inbox GET failed', 500);
  }
}
