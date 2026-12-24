/**
 * `GET /api/games/[gameId]/art` — the old art rounds with their picture counts (`ArtBoard`).
 * `GET /api/games/[gameId]/art?round=<r>` — one round's pictures with what was recorded about them (`ArtRound`).
 * Read only: pictures are judged in the Hall, so there is no POST (the framework answers 405). An unknown game is 404;
 * a game without art answers `configured: false` with the reason; a bad round name is 400 and an unknown round 404.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { getGame, isBuiltInGameId } from '@/lib/games/registry';
import { isRoundName } from '@/lib/games/art/artConfig';
import { readArtBoard, readArtRound } from '@/lib/games/art/readArtRounds';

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
