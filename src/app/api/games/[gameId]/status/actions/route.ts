/**
 * `POST /api/games/[gameId]/status/actions` `{ kind, dimension?, problemId?, value?, choice?, draft?, gate?, seen?, inboxId?, note? }` - HUMAN GATED: the
 * owner's click on the Floor Plan. Refused 403 unless it is a browser fetch carrying the page token in `x-poof-gate`
 * (`@/lib/game-status/gate`). `recordOwnerAction` commits the decision change, the history line and the inbox item
 * the agent reads next in one transaction (`dismiss` makes no inbox item: it names a failed click by `inboxId`). Answers `{ inboxId, snapshotAt, supersededId? }`.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { isWellFormedGameId } from '@/lib/games/types';
import { statusGateRefusal } from '@/lib/game-status/gate';
import { recordOwnerAction, type OwnerAction } from '@/lib/game-status/writes';

type Ctx = { params: Promise<{ gameId: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const refusal = statusGateRefusal(req.headers);
    if (refusal) return apiError(refusal, 403);
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b || typeof b !== 'object' || Array.isArray(b)) return apiError('body must be a JSON object', 400);
    const input: OwnerAction = {
      kind: b.kind as OwnerAction['kind'],
      ...(b.dimension !== undefined ? { dimension: b.dimension as string } : {}),
      ...(b.problemId !== undefined ? { problemId: b.problemId as string } : {}),
      ...(b.value !== undefined ? { value: b.value as string } : {}),
      ...(b.choice !== undefined ? { choice: b.choice as string } : {}),
      ...(b.gate !== undefined ? { gate: b.gate as string } : {}),
      ...(b.seen !== undefined ? { seen: b.seen as string } : {}),
      ...(b.draft !== undefined ? { draft: b.draft as string } : {}),
      ...(b.inboxId !== undefined ? { inboxId: b.inboxId as string } : {}),
      ...(b.note !== undefined ? { note: b.note as string } : {}),
    };
    const now = new Date();
    const r = recordOwnerAction(gameId, input, { now });
    if (!r.ok) return apiError(r.error, r.status);
    return apiSuccess({
      inboxId: r.data.inboxId, snapshotAt: now.toISOString(), ...(r.data.supersededId ? { supersededId: r.data.supersededId } : {}),
    });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'status action failed', 500);
  }
}
