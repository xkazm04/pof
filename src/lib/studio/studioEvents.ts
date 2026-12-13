/**
 * Server-only: the per-thread live event registry behind `GET /api/studio/[gameId]/threads/[slug]/stream`
 * (the `packaging/cook-jobs.ts` shape). Spark game-cockpit Phase B, 2026-12-13.
 *
 * One channel per `<gameId>/<slug>`, held on `globalThis` (survives hot reload, not a restart: a client that
 * reconnects after a restart gets the thread's current state from the REST reads, never a fabricated replay).
 * Every event gets a monotonic `seq`; the buffer keeps the newest `MAX_BUFFERED` (deltas are the bulk), so a
 * reconnect with `after=<seq>` replays what it missed and then follows live. A listener that throws is detached.
 * Writers: threadRunner.ts (thread, message, delta, tool, refused) and boardStore.ts (board, refused).
 */
import { logger } from '@/lib/logger';
import type { StudioEvent } from '@/lib/studio/studioTypes';

/** An event as a writer publishes it (the registry stamps `seq`). */
export type StudioEventInput = StudioEvent extends infer E ? (E extends { seq: number } ? Omit<E, 'seq'> : never) : never;

export const MAX_BUFFERED = 2000;

type Listener = (e: StudioEvent) => void;
interface Channel { seq: number; events: StudioEvent[]; listeners: Set<Listener> }
interface Registry { channels: Map<string, Channel> }

const g = globalThis as typeof globalThis & { __pofStudioEvents?: Registry };
const reg: Registry = (g.__pofStudioEvents ??= { channels: new Map() });

const keyOf = (gameId: string, slug: string) => `${gameId}/${slug}`;

function channel(gameId: string, slug: string): Channel {
  const k = keyOf(gameId, slug);
  let c = reg.channels.get(k);
  if (!c) { c = { seq: 0, events: [], listeners: new Set() }; reg.channels.set(k, c); }
  return c;
}

/** Publish one event to a thread's channel; returns the stamped event. */
export function publishStudioEvent(gameId: string, slug: string, input: StudioEventInput): StudioEvent {
  const c = channel(gameId, slug);
  const ev = { ...input, seq: ++c.seq } as StudioEvent;
  c.events.push(ev);
  if (c.events.length > MAX_BUFFERED) c.events.splice(0, c.events.length - MAX_BUFFERED);
  for (const l of c.listeners) {
    try { l(ev); } catch (e) { logger.warn('[studio-events] a subscriber threw; detaching it', e); c.listeners.delete(l); }
  }
  return ev;
}

/** Replay every buffered event with `seq > after`, then follow live. Returns the unsubscribe. */
export function subscribeStudio(gameId: string, slug: string, after: number, listener: Listener): () => void {
  const c = channel(gameId, slug);
  for (const ev of c.events) if (ev.seq > after) listener(ev);
  c.listeners.add(listener);
  return () => { c.listeners.delete(listener); };
}

/** The newest seq on a channel (0 when nothing was published). */
export function lastStudioSeq(gameId: string, slug: string): number {
  return reg.channels.get(keyOf(gameId, slug))?.seq ?? 0;
}
