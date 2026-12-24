'use client';

/**
 * Reads the lore room's data through the `FloorSource`, whose session cache holds it (`../data/floorSource`). Each
 * read starts from what is already held (`source.peek`), so coming back from a record paints the board on its first
 * frame; the index of records it can open and the pictures of its people arrive after it. An answer belongs to its
 * game, not to the source object: when the shell hands over a new source the room reads again behind the board it is
 * showing, and never goes back to "reading" or throws a shown document away because a check failed.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Lore } from '@pof-std/contracts';
import type { FloorL1, FloorL2Index } from '@/lib/floor/types';
import type { FloorSource } from '../data/floorSource';

export interface LoreRead {
  status: 'loading' | 'ready' | 'error';
  lore: Lore | null;
  error?: string;
}
const LOADING: LoreRead = { status: 'loading', lore: null };
const ready = (lore: Lore | null): LoreRead => ({ status: 'ready', lore });

export function useLore(source: FloorSource, gameId: string): LoreRead & { retry: () => void } {
  const [got, setGot] = useState<{ gameId: string; read: LoreRead } | null>(null);
  const [tries, setTries] = useState(0);
  const mine = got?.gameId === gameId ? got.read : null;
  const held = mine ? undefined : source.peek?.lore(gameId);
  useEffect(() => {
    let live = true;
    const shown = source.peek?.lore(gameId);
    void source.lore(gameId).then((r) => {
      if (!live) return;
      setGot((was) => {
        const now = was?.gameId === gameId && was.read.status === 'ready' ? was.read : shown !== undefined ? ready(shown) : null;
        if (!r.ok) return now ? (was?.read === now ? was : { gameId, read: now }) : { gameId, read: { status: 'error', lore: null, error: r.error } };
        return was?.read === now && now?.lore === r.data ? was : { gameId, read: ready(r.data) };
      });
    });
    return () => { live = false; };
  }, [source, gameId, tries]);
  const retry = useCallback(() => { setGot(null); setTries((n) => n + 1); }, []);
  return { ...(mine ?? (held !== undefined ? ready(held) : LOADING)), retry };
}

/** Which rows open a page of their own (`ix` null until it is read: the board does not wait for it), and whether the read failed. */
export function useL2Index(source: FloorSource, gameId: string): { ix: FloorL2Index | null; failed: boolean } {
  const [got, setGot] = useState<{ gameId: string; ix: FloorL2Index | null } | null>(null);
  useEffect(() => {
    let live = true;
    void source.l2Index(gameId).then((r) => {
      if (!live) return;
      // A failed check never throws an index that was read away.
      setGot((was) => (was?.gameId === gameId && (!r.ok || was.ix === r.data) ? was : { gameId, ix: r.ok ? r.data : null }));
    });
    return () => { live = false; };
  }, [source, gameId]);
  const mine = got?.gameId === gameId ? got : null;
  const ix = mine?.ix ?? source.peek?.l2Index(gameId) ?? null;
  return { ix, failed: !!mine && !ix };
}

/** Pictures of the rows, by `<room>/<row id>`; read once something is selected, so the board itself loads none. */
export type Faces = ReadonlyMap<string, string>;
/** The largest a face is drawn, in CSS px (the record's head). */
const FACE_W = 74;
const NO_FACES: Faces = new Map();
function facesOf(source: FloorSource, gameId: string, rooms: readonly { node: string; l1: FloorL1 | null | undefined }[]): Faces {
  const m = new Map<string, string>();
  for (const { node, l1 } of rooms) for (const row of l1?.rows ?? []) if (row.image) m.set(`${node}/${row.id}`, source.mediaUrl(gameId, row.image, { w: FACE_W }));
  return m;
}

export function useFaces(source: FloorSource, gameId: string, lore: Lore, wanted: boolean): Faces {
  const [got, setGot] = useState<{ gameId: string; source: FloorSource; faces: Faces } | null>(null);
  // A renewed source may address a picture anew: read again behind the faces on the page.
  const mine = got?.gameId === gameId ? got : null, done = mine?.source === source;
  const nodes = useMemo(() => [...new Set([...lore.characters, ...lore.places].map((x) => x.l1?.node).filter((n): n is string => !!n))], [lore]);
  const held = useMemo(() => (wanted && !done && source.peek ? facesOf(source, gameId, nodes.map((node) => ({ node, l1: source.peek?.l1(gameId, node) }))) : NO_FACES), [source, gameId, nodes, wanted, done]);
  useEffect(() => {
    if (!wanted || done) return;
    let live = true;
    void Promise.all(nodes.map(async (node) => { const r = await source.l1(gameId, node); return { node, l1: r.ok ? r.data : null }; }))
      .then((all) => { if (live) setGot({ gameId, source, faces: facesOf(source, gameId, all) }); });
    return () => { live = false; };
  }, [source, gameId, nodes, wanted, done]);
  return mine ? mine.faces : held;
}
