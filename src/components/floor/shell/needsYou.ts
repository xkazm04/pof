'use client';

/**
 * What waits for the owner in each game: exactly the entries the Hall lists under "For you", taken from the Hall's own
 * queue (how many, and which comes first). The open game is counted first; the others one at a time while the page is
 * idle, after every plan is in, and then in turn, one per tick. A game is counted again when it was written to or its
 * plan or Hall changed. A game that is not read yet, or could not be read, has no number at all; `useHallRead` says
 * which of the two it is, and when the number was last checked.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { FloorHall, FloorL0 } from '@/lib/floor/types';
import { floorRoutes } from '@/lib/floor/routes';
import { lastChecked, subscribeChecks } from '../data/floorCache';
import { subscribeFloor } from '../data/floorSource';
import { buildDocket, queueOf, type Entry } from '../hall/docket';
import type { HallWaiting } from '../plan/types';
import { pickSource, type PickedPlan } from './sources';
import { whenIdle } from './whenIdle';

/** What the entry asks of the owner, before its name: a name alone ("Combat map") does not say what waits there. */
export function askOf(e: Pick<Entry, 'kind' | 'bucket' | 'name'>): string {
  const verb = e.kind === 'voice' ? 'Cast the voice'
    : ({ 'Stale judge reviews': 'Old review', 'Checks to review': 'Failed check', 'New rounds': 'New round', 'Choose an option': 'Choose', 'Open question': 'Decide', 'Asked now': 'Decide', 'Drafts to confirm': 'Confirm', 'Depends on a decision': 'Decide' } as Partial<Record<string, string>>)[e.bucket];
  return verb ? `${verb}: ${e.name}` : e.name;
}

export function needsYou(hall: FloorHall, l0: FloorL0): HallWaiting {
  const q = queueOf(buildDocket(hall, l0), new Set());
  const e = q[0];
  const holes = hall.holes?.waiting;
  return { count: q.length, ...(e ? { top: { kind: e.urlKind, id: e.id, name: askOf(e) } } : {}), ...(holes ? { holes } : {}), ...(hall.loreUnread ? { loreUnread: true } : {}) };
}
const same = (a: HallWaiting | undefined, b: HallWaiting) => !!a && a.count === b.count && a.holes === b.holes && a.loreUnread === b.loreUnread && a.top?.kind === b.top?.kind && a.top?.id === b.top?.id && a.top?.name === b.top?.name;

/** `reading`: the count is on its way. `unread`: the Hall could not be read, so there is none. */
export type HallRead = 'reading' | 'unread';
const reads = new Map<string, HallRead>();
const readListeners = new Set<() => void>();
const subscribeReads = (cb: () => void) => { readListeners.add(cb); return () => { readListeners.delete(cb); }; };
function setRead(gameId: string, state?: HallRead): void {
  if (reads.get(gameId) === state) return;
  if (state) reads.set(gameId, state); else reads.delete(gameId);
  for (const cb of [...readListeners]) cb();
}

/** The games whose Hall held nothing at all the last time it was read. */
const empties = new Set<string>();
const hallIsEmpty = (h: FloorHall): boolean => !h.decisions.length && !h.explorations.length && !h.voice.length && !h.operations.length && !h.agents.measured.value;
function setEmpty(gameId: string, empty: boolean): void {
  if (empties.has(gameId) === empty) return;
  if (empty) empties.add(gameId); else empties.delete(gameId);
  for (const cb of [...readListeners]) cb();
}

/** The older of the two checks the number rests on (the Hall's and the plan's). */
function checkedOf(gameId: string): number | undefined {
  const plan = lastChecked(floorRoutes.l0(gameId)), hall = lastChecked(floorRoutes.hall(gameId));
  return plan !== undefined && hall !== undefined ? Math.min(plan, hall) : hall ?? plan;
}

export function useHallRead(gameId: string): { state?: HallRead; checked?: number; empty: boolean } {
  const state = useSyncExternalStore(subscribeReads, () => reads.get(gameId), () => undefined);
  const checked = useSyncExternalStore(subscribeChecks, () => checkedOf(gameId), () => undefined);
  const empty = useSyncExternalStore(subscribeReads, () => empties.has(gameId), () => false);
  return { state, checked, empty };
}

type Readable = Extract<PickedPlan, { ok: true }>;

export function useNeedsYou(ids: readonly string[], plans: ReadonlyMap<string, PickedPlan>, open?: string): ReadonlyMap<string, HallWaiting> {
  const [counts, setCounts] = useState<ReadonlyMap<string, HallWaiting>>(new Map());
  const counted = useRef(new Set<string>());
  const all = ids.length > 0 && ids.every((id) => plans.has(id));

  const count = useCallback(async (p: Readable, live: () => boolean) => {
    const id = p.gameId;
    if (!counted.current.has(id) && reads.get(id) !== 'unread') setRead(id, 'reading');
    const [hall, l0] = await Promise.all([p.source.hall(id), p.source.l0(id)]);
    if (!live()) return;
    if (!hall.ok || !l0.ok) { setRead(id, 'unread'); return; }
    counted.current.add(id);
    setRead(id);
    setEmpty(id, hallIsEmpty(hall.data));
    const n = needsYou(hall.data, l0.data);
    setCounts((m) => (same(m.get(id), n) ? m : new Map(m).set(id, n)));
  }, []);
  const follow = useCallback((p: Readable, live: () => boolean) => subscribeFloor(p.gameId, (url) => {
    if (url === undefined || url === floorRoutes.hall(p.gameId) || url === floorRoutes.l0(p.gameId)) void count(p, live);
  }), [count]);

  // The open game does not wait for the others' plans.
  useEffect(() => {
    if (!open) return;
    let live = true;
    let off = () => {};
    const alive = () => live;
    setRead(open, counted.current.has(open) ? undefined : 'reading');
    void pickSource(open).then((p) => {
      if (!live) return;
      if (!p.ok) { setRead(open, 'unread'); return; }
      off = follow(p, alive);
      void count(p, alive);
    });
    return () => { live = false; off(); };
  }, [open, count, follow]);

  useEffect(() => {
    if (!all) return;
    let live = true;
    let cancel = () => {};
    const alive = () => live;
    const others = [...plans.values()].filter((p): p is Readable => p.ok && p.gameId !== open);
    const offs = others.map((p) => follow(p, alive));
    const waiting = [...others];
    const next = () => {
      const p = waiting.shift();
      if (p && live) cancel = whenIdle(() => { void count(p, alive).then(next); });
    };
    next();
    // A number nobody asks about again would stand for days: one game per tick, in turn, never all at once.
    let turn = 0;
    const tick = setInterval(() => {
      if (others.length && document.visibilityState !== 'hidden') void count(others[turn++ % others.length], alive);
    }, UI_TIMEOUTS.floorOtherGameCount);
    return () => { live = false; cancel(); clearInterval(tick); for (const off of offs) off(); };
  }, [all, plans, open, count, follow]);
  return counts;
}
