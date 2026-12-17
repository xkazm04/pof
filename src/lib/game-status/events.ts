/**
 * Server-only: the per-game live signal behind `GET /api/games/[gameId]/status/stream` (the `studioEvents.ts` shape).
 *
 * One channel per gameId, held on `globalThis` (survives hot reload, not a restart). Every committed status write
 * publishes ONE `status.changed` event; it carries no data beyond `{ gameId, at }` because the page re-reads the
 * snapshot over REST, so a missed or replayed event can never show a stale fact. Each event gets a monotonic `seq`
 * and the newest `MAX_BUFFERED` are kept, so a reconnect with `after=<seq>` learns it missed something.
 * A listener that throws is detached.
 */
import { logger } from '@/lib/logger';

export const STATUS_CHANGED = 'status.changed' as const;
export const MAX_BUFFERED = 50;

export interface StatusChangedEvent { type: typeof STATUS_CHANGED; gameId: string; at: string; seq: number }

type Listener = (e: StatusChangedEvent) => void;
interface Channel { seq: number; events: StatusChangedEvent[]; listeners: Set<Listener> }
interface Registry { channels: Map<string, Channel> }

const g = globalThis as typeof globalThis & { __pofGameStatusEvents?: Registry };
const reg: Registry = (g.__pofGameStatusEvents ??= { channels: new Map() });

function channel(gameId: string): Channel {
  let c = reg.channels.get(gameId);
  if (!c) { c = { seq: 0, events: [], listeners: new Set() }; reg.channels.set(gameId, c); }
  return c;
}

/** Publish `status.changed` for a game; called by `writes.ts` after a write commits. Returns the stamped event. */
export function publishStatusChanged(gameId: string, at: string): StatusChangedEvent {
  const c = channel(gameId);
  const ev: StatusChangedEvent = { type: STATUS_CHANGED, gameId, at, seq: ++c.seq };
  c.events.push(ev);
  if (c.events.length > MAX_BUFFERED) c.events.splice(0, c.events.length - MAX_BUFFERED);
  for (const l of c.listeners) {
    try { l(ev); } catch (e) { logger.warn('[game-status-events] a subscriber threw; detaching it', e); c.listeners.delete(l); }
  }
  return ev;
}

/** Replay every buffered event with `seq > after`, then follow live. Returns the unsubscribe. */
export function subscribeStatus(gameId: string, after: number, listener: Listener): () => void {
  const c = channel(gameId);
  for (const ev of c.events) if (ev.seq > after) listener(ev);
  c.listeners.add(listener);
  return () => { c.listeners.delete(listener); };
}

/** The newest seq on a game's channel (0 when nothing was published). */
export function lastStatusSeq(gameId: string): number {
  return reg.channels.get(gameId)?.seq ?? 0;
}
