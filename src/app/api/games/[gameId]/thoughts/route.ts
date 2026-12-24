/**
 * `POST /api/games/[gameId]/thoughts` `{ kind, text, worker? }` - HUMAN GATED (the Floor Plan's page token, `statusGateRefusal`,
 * like `.../status/actions`): the owner sends a thought. `createThought` writes the thought, its parts and its Daily
 * run entry in one transaction. `worker` `session` (the default) is the owner's own Claude Code session: the thought
 * waits in the inbox and nothing is started. `poof` has the runner start its first part (`startThought`). A runner that
 * refuses does not undo the thought: the answer carries `runner: "<why>"` and the thought waits for Resume.
 * `records` (`{ room, filter?, items: [{ id, name? }] }`) hands records over: every id must be a row of that room now.
 * Answers `{ thought, runner? }`.
 */
import type { NextRequest } from 'next/server';
import { CreateThoughtBodySchema, runParse } from '@pof-std/contracts';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { getOriginFromRequest } from '@/lib/constants';
import { ensurePofMcpConfig } from '@/lib/dispatch/pofMcpConfig';
import { isWellFormedGameId } from '@/lib/games/types';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import { statusGateRefusal } from '@/lib/game-status/gate';
import { issuesText } from '@/lib/game-status/writes';
import { readHandOver } from '@/lib/dispatch/thoughtRecords';
import { createThought } from '@/lib/dispatch/thoughtStore';
import { startThought } from '@/lib/dispatch/runner';

type Ctx = { params: Promise<{ gameId: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const refusal = statusGateRefusal(req.headers);
    if (refusal) return apiError(refusal, 403);
    const game = resolveGame(gameId);
    if (!game.ok) return apiError(game.error, 404);
    const body = runParse(CreateThoughtBodySchema, await req.json().catch(() => null));
    if (!body.ok) return apiError(issuesText('', body.issues), 400);
    // The records are read from the room now; one that is not there refuses the whole thought.
    const handed = body.value.records ? readHandOver(gameId, body.value.records) : undefined;
    if (handed && !handed.ok) return apiError(handed.error, 400);
    const r = createThought(gameId, body.value, handed?.ok ? { records: handed.data } : {});
    if (!r.ok) return apiError(r.error, r.status);
    if (r.data.thought.worker === 'session') return apiSuccess({ thought: r.data.thought });
    ensurePofMcpConfig(getOriginFromRequest(req)); // the run's tools call back to the address the owner is on
    const started = startThought(gameId, r.data.thought.id);
    return apiSuccess({ thought: r.data.thought, ...(started.ok ? {} : { runner: started.error }) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'sending the thought failed', 500);
  }
}
