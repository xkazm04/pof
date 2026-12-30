/**
 * `GET /api/games/[gameId]/status/stream?after=<seq>` - SSE: one `status.changed` frame `{ type, gameId, at, seq }`
 * per committed status write (`@/lib/game-status/events`), with an `id: <seq>` line; a heartbeat frame
 * `{ type: 'heartbeat', seq }` every `UI_TIMEOUTS.sseKeepalive`. Replays buffered events with `seq > after` (or the
 * `Last-Event-ID` an EventSource sends on reconnect). The page re-reads `GET .../status` on each event; the frame
 * itself carries no status. `series.changed` signals changes outside the followed game channels.
 * On connect, `series.current` names each series' members so the Floor Plan can check warm plans after reconnecting.
 * A client disconnect unsubscribes at once.
 * A game that shares its folder with a built-in game reads that id's voice stores too (`FloorGame.dataIds`), so those
 * channels are followed as well, from now on.
 */
import type { NextRequest } from 'next/server';
import { apiError, withRoute } from '@/lib/api-utils';
import { UI_TIMEOUTS } from '@/lib/constants';
import { isWellFormedGameId } from '@/lib/games/types';
import { lastStatusSeq, subscribeSeriesStatus, subscribeStatus, type StatusChangedEvent } from '@/lib/game-status/events';
import { floorGame } from '@/lib/floor/read/game';
import { listSeries } from '@/lib/series/seriesDb';

type Ctx = { params: Promise<{ gameId: string }> };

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
      const game = floorGame(gameId, { snapshot: null });
      const otherIds = game.ok ? game.data.dataIds.filter((id) => id !== gameId) : [];
      const offs = [subscribeStatus(gameId, after, send), ...otherIds.map((id) => subscribeStatus(id, lastStatusSeq(id), send))];
      offs.push(subscribeSeriesStatus((series) => {
        if (!series.games.some((id) => id === gameId || otherIds.includes(id))) {
          write(`data: ${JSON.stringify({ type: 'series.changed', series })}\n\n`);
        }
      }));
      unsubscribe = () => { for (const off of offs) off(); };
      // Reopening the line also checks warm member plans after writes made while the page was away.
      for (const series of listSeries(game.ok ? game.data.db : undefined)) write(`data: ${JSON.stringify({
        type: 'series.current', series: { id: series.id, games: series.parts.map(({ game }) => game) },
      })}\n\n`);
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
