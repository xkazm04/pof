/**
 * `GET /api/games/[gameId]/status/stream?after=<seq>` - SSE: one `status.changed` frame `{ type, gameId, at, seq }`
 * per committed status write (`@/lib/game-status/events`), with an `id: <seq>` line; a heartbeat frame
 * `{ type: 'heartbeat', seq }` every `UI_TIMEOUTS.sseKeepalive`. Replays buffered events with `seq > after` (or the
 * `Last-Event-ID` an EventSource sends on reconnect). The page re-reads `GET .../status` on each event; the frame
 * itself carries no status. A client disconnect unsubscribes at once. The Studio stream route is the pattern.
 * A game that shares its folder with a built-in game reads that id's voice stores too (`FloorGame.dataIds`), so those
 * channels are followed as well, from now on.
 */
import type { NextRequest } from 'next/server';
import { apiError, withRoute } from '@/lib/api-utils';
import { UI_TIMEOUTS } from '@/lib/constants';
import { isWellFormedGameId } from '@/lib/games/types';
import { lastStatusSeq, subscribeStatus, type StatusChangedEvent } from '@/lib/game-status/events';
import { floorGame } from '@/lib/floor/read/game';

type Ctx = { params: Promise<{ gameId: string }> };

/** The other ids whose stores this game's pages read. */
function otherIds(gameId: string): string[] {
  const game = floorGame(gameId, { snapshot: null });
  return game.ok ? game.data.dataIds.filter((id) => id !== gameId) : [];
}

function cursorOf(req: NextRequest): number {
  const raw = new URL(req.url).searchParams.get('after') ?? req.headers.get('last-event-id') ?? '0';
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export const GET = withRoute(async (req: NextRequest, ctx: Ctx) => {
  const { gameId } = await ctx.params;
  // A game with no status yet may still be streamed: the page waits for the agent's first write (onboarding).
  if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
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
      // A first frame at once, so the page hears that the line is open before the first heartbeat.
      write(': open\n\n');
      const send = (ev: StatusChangedEvent) => write(`id: ${ev.seq}\ndata: ${JSON.stringify(ev)}\n\n`);
      const offs = [subscribeStatus(gameId, after, send), ...otherIds(gameId).map((id) => subscribeStatus(id, lastStatusSeq(id), send))];
      unsubscribe = () => { for (const off of offs) off(); };
      heartbeat = setInterval(() => {
        write(`data: ${JSON.stringify({ type: 'heartbeat', seq: lastStatusSeq(gameId) })}\n\n`);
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
}, 'Unable to open the stream');
