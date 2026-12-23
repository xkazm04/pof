/**
 * `GET  /api/games/[gameId]/art` — every art-direction round, newest first, with image and judged counts (`ArtBoard`).
 * `GET  /api/games/[gameId]/art?round=<r>` — one round's images with their verdicts (`ArtRound`).
 * `POST /api/games/[gameId]/art` `{ round, verdicts: [{ id, verdict, comment? }] }` (`ArtVerdictsSubmit`) — records
 * keep/drop verdicts in the round's `verdicts.json` and answers the updated `ArtRound`. Behind `requireOperator`.
 * An unknown game is 404; a game without art answers `configured: false` with the reason; a bad round name is 400
 * and an unknown round 404. Writes: `writeArtVerdicts.ts`.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { gateRefusal } from '@/lib/voice/gate';
import { getGame, isBuiltInGameId } from '@/lib/games/registry';
import { isRoundName } from '@/lib/games/art/artConfig';
import { readArtBoard, readArtRound } from '@/lib/games/art/readArtRounds';
import { writeArtVerdicts } from '@/lib/games/art/writeArtVerdicts';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isBuiltInGameId(gameId)) return apiError('Unknown game', 404);
    const game = getGame(gameId);
    const round = req.nextUrl.searchParams.get('round');
    if (round === null) return apiSuccess(readArtBoard(game));
    if (!isRoundName(round)) return apiError('round must be a folder name ([A-Za-z0-9._-], no ..)', 400);
    if (!game.art) return apiError(`${gameId} has no art rounds`, 404);
    const view = readArtRound(game, round);
    return view ? apiSuccess(view) : apiError(`no art round ${round}`, 404);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'art GET failed', 500);
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    // Owner decisions sit behind the human gate (fleet DECISION 2026-11-03): only the Art room page, holding a token
    // minted by `/api/games/[gameId]/decisions/gate` for a browser fetch, may record a verdict.
    const refusal = gateRefusal(req.headers);
    if (refusal) return apiError(refusal.replace(/Voice room/g, 'Art room'), 403);
    const { gameId } = await ctx.params;
    if (!isBuiltInGameId(gameId)) return apiError('Unknown game', 404);
    const game = getGame(gameId);
    if (!game.art) return apiError(`${gameId} has no art rounds`, 404);
    const body: unknown = await req.json().catch(() => null);
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return apiError('body must be a JSON object { round, verdicts }', 400);
    const { round, verdicts } = body as { round?: unknown; verdicts?: unknown };
    if (typeof round !== 'string' || !isRoundName(round)) return apiError('round must be a folder name ([A-Za-z0-9._-], no ..)', 400);
    const r = await writeArtVerdicts(game, round, verdicts);
    if (!r.ok) return apiError(r.reason, r.status);
    return apiSuccess(r.round);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'art POST failed', 500);
  }
}
