/**
 * `POST /api/studio/[gameId]/threads/[slug]/messages` `StudioSendMessage { text }` — the owner's message starts a
 * turn. Operator only AND behind the human gate (a click in the Studio page carrying its gate token; the CLI and the
 * session's own tools are refused 403). Answers 202 `{ turn }`; a refused start (running, capped, breached, closed,
 * the inbox) answers 409 with the reason. Spark game-cockpit Phase B.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, readJsonObject } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { getOriginFromRequest } from '@/lib/constants';
import { getGame, isGameId } from '@/lib/games/registry';
import { gateRefusal } from '@/lib/voice/gate';
import { STUDIO_MESSAGE_MAX, STUDIO_SLUG } from '@/lib/studio/studioTypes';
import { ensureStudioMcpConfig } from '@/lib/studio/studioMcp';
import { getThreadRow } from '@/lib/studio/threadStore';
import { startTurn } from '@/lib/studio/threadRunner';

type Ctx = { params: Promise<{ gameId: string; slug: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const { gameId, slug } = await ctx.params;
    if (!isGameId(gameId)) return apiError('Unknown game', 404);
    if (!getGame(gameId).studio) return apiError(`${gameId} has no Studio (GameDef.studio is not declared)`, 404);
    if (!STUDIO_SLUG.test(slug)) return apiError('slug is not a Studio slug', 400);
    const refusal = gateRefusal(req.headers);
    if (refusal) return apiError(refusal.replace(/verdicts and casting are set/g, 'Studio messages are sent').replace(/Voice room/g, 'Studio'), 403);
    const body = await readJsonObject(req);
    if (!body.ok) return body.error;
    const { text } = body.data;
    if (typeof text !== 'string' || !text.trim()) return apiError('text is required', 400);
    if (text.length > STUDIO_MESSAGE_MAX) return apiError(`text is longer than ${STUDIO_MESSAGE_MAX} characters`, 400);
    if (!getThreadRow(gameId, slug)) return apiError(`no thread ${slug} for ${gameId}`, 404);
    const mcp = ensureStudioMcpConfig(getOriginFromRequest(req));
    if (!mcp.ok) return apiError(`the Studio MCP config could not be written: ${mcp.error}`, 500);
    const started = startTurn(gameId, slug, text, { kind: 'owner' });
    if (!started.ok) return apiError(started.error, 409);
    return apiSuccess(started.data, 202);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio message POST failed', 500);
  }
}
