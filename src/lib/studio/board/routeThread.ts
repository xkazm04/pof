/**
 * Server-only: the shared front of the board routes (`/api/studio/[gameId]/threads/[slug]/{board,cards,asks,ready,file}`).
 * Unknown game 404; a game without `studio` 404 with the reason; a slug outside `STUDIO_SLUG` 400 (refused before
 * use: it becomes a branch and a folder name); an unknown thread 404, except `inbox` on a write, which is created on
 * first use (external sessions that name no thread land there).
 */
import { apiError } from '@/lib/api-utils';
import { getGame, isGameId } from '@/lib/games/registry';
import type { GameDef } from '@/lib/games/types';
import { ensureInboxThread, getThreadRow, type ThreadRow } from '@/lib/studio/threadStore';
import { INBOX_SLUG, STUDIO_SLUG } from '@/lib/studio/studioTypes';

export type RouteThread =
  | { ok: true; game: GameDef; thread: ThreadRow }
  | { ok: false; response: ReturnType<typeof apiError> };

export function routeGame(gameId: string, slug: string): { ok: true; game: GameDef } | { ok: false; response: ReturnType<typeof apiError> } {
  if (!isGameId(gameId)) return { ok: false, response: apiError('Unknown game', 404) };
  const game = getGame(gameId);
  if (!game.studio) return { ok: false, response: apiError(`${gameId} has no Studio (GameDef.studio is not declared)`, 404) };
  if (!STUDIO_SLUG.test(slug)) return { ok: false, response: apiError('thread must be a lowercase kebab slug (2-40 characters)', 400) };
  return { ok: true, game };
}

export function routeThread(gameId: string, slug: string, opts: { createInbox?: boolean } = {}): RouteThread {
  const g = routeGame(gameId, slug);
  if (!g.ok) return g;
  const thread = getThreadRow(g.game.id, slug) ?? (opts.createInbox && slug === INBOX_SLUG ? ensureInboxThread(g.game.id) : undefined);
  if (!thread) return { ok: false, response: apiError(`no thread ${slug} in ${gameId}`, 404) };
  return { ok: true, game: g.game, thread };
}

export const isObjectBody = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
