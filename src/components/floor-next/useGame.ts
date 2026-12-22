'use client';

/** One game's plan, Hall and derived views, read once for whichever prototype is on screen. Read-only. */
import { useEffect, useMemo, useState } from 'react';
import { apiSource } from '@/components/floor/data/floorSource';
import { buildDocket, type Docket } from '@/components/floor/hall/docket';
import { buildPlanModel, type PlanModel } from '@/components/floor/plan/model';
import { sizedPicture } from '@/lib/floor/routes';
import { floorHref } from '@/lib/floor/url';
import type { FloorHall, FloorL0 } from '@/lib/floor/types';
import type { Entry } from '@/components/floor/hall/docket';

export interface Game {
  id: string;
  l0: FloorL0;
  model: PlanModel;
  docket: Docket | null;
  /** A picture of the game (or of the Studio) at the width it is drawn. */
  pic: (path: string, w: number) => string;
  /** The game file behind an L0 image key, when it is served. */
  served: (image: string | undefined) => string | undefined;
  roomHref: (room: string) => string;
  entryHref: (e: Entry) => string;
  hallHref: string;
}

export function useGame(id: string): { game?: Game; error?: string } {
  const [read, setRead] = useState<{ id: string; l0?: FloorL0; hall?: FloorHall; error?: string }>({ id });
  useEffect(() => {
    let live = true;
    const put = (p: object) => { if (live) setRead((r) => (r.id === id ? { ...r, ...p } : { id, ...p })); };
    void apiSource.l0(id).then((a) => put(a.ok ? { l0: a.data } : { error: a.error }));
    void apiSource.hall(id).then((h) => { if (h.ok) put({ hall: h.data }); });
    return () => { live = false; };
  }, [id]);
  const { l0, hall, error } = read.id === id ? read : { l0: undefined, hall: undefined, error: undefined };
  const game = useMemo<Game | undefined>(() => (l0 ? {
    id, l0, model: buildPlanModel(l0), docket: hall ? buildDocket(hall, l0) : null,
    pic: (p, w) => (p.startsWith('/') ? sizedPicture(p, w) : apiSource.mediaUrl(id, p, { w })),
    served: (i) => (i ? (l0.images ? l0.images[i] : i) : undefined),
    roomHref: (room) => floorHref({ gameId: id, at: { layer: 'room', room } }),
    entryHref: (e) => floorHref({ gameId: id, at: { layer: 'hall', item: { kind: e.urlKind, id: e.id } } }),
    hallHref: floorHref({ gameId: id, at: { layer: 'hall' } }),
  } : undefined), [id, l0, hall]);
  return { game, error };
}
