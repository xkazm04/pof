'use client';

/**
 * How many things wait for the owner in each game: exactly the entries the Hall lists under "For you", counted by the
 * Hall's own queue. Read one game at a time while the page is idle, after every plan is in; read again when a game was
 * written to or its plan changed. A game that is not read yet, or could not be read, has no number at all.
 */
import { useEffect, useState } from 'react';
import type { FloorHall, FloorL0 } from '@/lib/floor/types';
import { floorRoutes } from '@/lib/floor/routes';
import { subscribeFloor } from '../data/floorSource';
import { buildDocket, queueOf } from '../hall/docket';
import type { PickedPlan } from './sources';
import { whenIdle } from './whenIdle';

export const needsYou = (hall: FloorHall, l0: FloorL0): number => queueOf(buildDocket(hall, l0), new Set()).length;

export function useNeedsYou(ids: readonly string[], plans: ReadonlyMap<string, PickedPlan>): ReadonlyMap<string, number> {
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(new Map());
  const all = ids.length > 0 && ids.every((id) => plans.has(id));
  useEffect(() => {
    if (!all) return;
    let live = true;
    let cancel = () => {};
    const waiting = [...plans.values()].filter((p) => p.ok);
    const count = async (p: Extract<PickedPlan, { ok: true }>) => {
      const [hall, l0] = await Promise.all([p.source.hall(p.gameId), p.source.l0(p.gameId)]);
      if (live && hall.ok && l0.ok) { const n = needsYou(hall.data, l0.data); setCounts((m) => (m.get(p.gameId) === n ? m : new Map(m).set(p.gameId, n))); }
    };
    const next = () => {
      const p = waiting.shift();
      if (p && live) cancel = whenIdle(() => { void count(p).then(next); });
    };
    const offs = waiting.map((p) => subscribeFloor(p.gameId, (url) => {
      if (url === undefined || url === floorRoutes.hall(p.gameId) || url === floorRoutes.l0(p.gameId)) void count(p);
    }));
    next();
    return () => { live = false; cancel(); for (const off of offs) off(); };
  }, [all, plans]);
  return counts;
}
