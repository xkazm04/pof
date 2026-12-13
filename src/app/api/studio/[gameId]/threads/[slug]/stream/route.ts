/**
 * `GET /api/studio/[gameId]/threads/[slug]/stream?after=<seq>` — the thread's live events as SSE (`StudioEvent`).
 * Replays every buffered event with `seq > after` (or the `Last-Event-ID` an EventSource sends on reconnect), then
 * follows live (`subscribeStudio`). Each event frame carries an `id: <seq>` line; a heartbeat frame (the channel's
 * current seq, no `id:` line) every `UI_TIMEOUTS.sseKeepalive`. A client disconnect unsubscribes at once.
 * After a server restart the buffer is empty: the client re-reads the thread over REST, nothing is fabricated.
 * Spark game-cockpit Phase B.
 */
import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { UI_TIMEOUTS } from '@/lib/constants';
import { getGame, isGameId } from '@/lib/games/registry';
import { lastStudioSeq, subscribeStudio } from '@/lib/studio/studioEvents';
import { STUDIO_SLUG, type StudioEvent } from '@/lib/studio/studioTypes';
import { getThreadRow } from '@/lib/studio/threadStore';

type Ctx = { params: Promise<{ gameId: string; slug: string }> };

function cursorOf(req: NextRequest): number {
  const raw = new URL(req.url).searchParams.get('after') ?? req.headers.get('last-event-id') ?? '0';
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const { gameId, slug } = await ctx.params;
  if (!isGameId(gameId)) return apiError('Unknown game', 404);
  if (!getGame(gameId).studio) return apiError(`${gameId} has no Studio (GameDef.studio is not declared)`, 404);
  if (!STUDIO_SLUG.test(slug)) return apiError('slug is not a Studio slug', 400);
  if (!getThreadRow(gameId, slug)) return apiError(`no thread ${slug} for ${gameId}`, 404);
  const after = cursorOf(req);

  const encoder = new TextEncoder();
  let closed = false;
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const cleanup = () => {
    closed = true;
    if (heartbeat) clearInterval(heartbeat);
    unsubscribe?.();
    unsubscribe = null;
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (frame: string) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(frame)); } catch { cleanup(); }
      };
      const send = (ev: StudioEvent) => write(`id: ${ev.seq}\ndata: ${JSON.stringify(ev)}\n\n`);
      unsubscribe = subscribeStudio(gameId, slug, after, send);
      heartbeat = setInterval(() => {
        const ev: StudioEvent = { seq: lastStudioSeq(gameId, slug), type: 'heartbeat' };
        write(`data: ${JSON.stringify(ev)}\n\n`);
      }, UI_TIMEOUTS.sseKeepalive);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
