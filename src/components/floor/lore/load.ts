'use client';

/**
 * Reads the lore room's data. The board draws as soon as the lore document is there; the index of records it can open
 * and the pictures of its people arrive after it. A document read once in this session draws at once on the next
 * visit and is re-read behind it, so coming back from a record never shows an empty room.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Lore } from '@pof-std/contracts';
import type { FloorL2Index } from '@/lib/floor/types';
import type { FloorSource } from '../data/floorSource';

export interface LoreRead {
  status: 'loading' | 'ready' | 'error';
  lore: Lore | null;
  error?: string;
  /** Changes when a re-read brought a different document. */
  rev: number;
}
interface Held { lore: Lore | null; text: string; rev: number }

const held = new WeakMap<FloorSource, Map<string, Held>>();
const indexes = new WeakMap<FloorSource, Map<string, FloorL2Index>>();
const LOADING: LoreRead = { status: 'loading', lore: null, rev: 0 };

function slot<T>(all: WeakMap<FloorSource, Map<string, T>>, source: FloorSource): Map<string, T> {
  const m = all.get(source) ?? new Map<string, T>();
  all.set(source, m);
  return m;
}
const known = (source: FloorSource, gameId: string): LoreRead => {
  const h = held.get(source)?.get(gameId);
  return h ? { status: 'ready', lore: h.lore, rev: h.rev } : LOADING;
};

export function useLore(source: FloorSource, gameId: string): LoreRead & { retry: () => void } {
  const [got, setGot] = useState<{ source: FloorSource; gameId: string; read: LoreRead } | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    void source.lore(gameId).then((r) => {
      if (!live) return;
      const m = slot(held, source), was = m.get(gameId);
      if (!r.ok) { if (!was) setGot({ source, gameId, read: { status: 'error', lore: null, error: r.error, rev: 0 } }); return; }
      const text = JSON.stringify(r.data);
      if (was && was.text === text) return;
      const next = { lore: r.data, text, rev: (was?.rev ?? 0) + 1 };
      m.set(gameId, next);
      setGot({ source, gameId, read: { status: 'ready', lore: next.lore, rev: next.rev } });
    });
    return () => { live = false; };
  }, [source, gameId, tries]);
  const retry = useCallback(() => { setGot(null); setTries((n) => n + 1); }, []);
  const read = got && got.source === source && got.gameId === gameId ? got.read : known(source, gameId);
  return { ...read, retry };
}

/** Which rows open a page of their own; null until it is read (the board does not wait for it). */
export function useL2Index(source: FloorSource, gameId: string): FloorL2Index | null {
  const [got, setGot] = useState<{ source: FloorSource; gameId: string; ix: FloorL2Index } | null>(null);
  useEffect(() => {
    let live = true;
    void source.l2Index(gameId).then((r) => {
      if (!live || !r.ok) return;
      slot(indexes, source).set(gameId, r.data);
      setGot({ source, gameId, ix: r.data });
    });
    return () => { live = false; };
  }, [source, gameId]);
  return got && got.source === source && got.gameId === gameId ? got.ix : indexes.get(source)?.get(gameId) ?? null;
}

/** Pictures of the rows, by `<room>/<row id>`; read once something is selected, so the board itself loads none. */
export type Faces = ReadonlyMap<string, string>;
const NO_FACES: Faces = new Map();
export function useFaces(source: FloorSource, gameId: string, lore: Lore, wanted: boolean): Faces {
  const [got, setGot] = useState<{ gameId: string; faces: Faces } | null>(null);
  const done = got?.gameId === gameId;
  useEffect(() => {
    if (!wanted || done) return;
    let live = true;
    const nodes = [...new Set([...lore.characters, ...lore.places].map((x) => x.l1?.node).filter((n): n is string => !!n))];
    void Promise.all(nodes.map(async (node) => ({ node, r: await source.l1(gameId, node) }))).then((all) => {
      if (!live) return;
      const m = new Map<string, string>();
      for (const { node, r } of all) if (r.ok && r.data) for (const row of r.data.rows) if (row.image) m.set(`${node}/${row.id}`, source.mediaUrl(gameId, row.image));
      setGot({ gameId, faces: m });
    });
    return () => { live = false; };
  }, [source, gameId, lore, wanted, done]);
  return done ? got.faces : NO_FACES;
}
