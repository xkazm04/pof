'use client';

/**
 * The game's record directory for the Desk: every L2 page the index knows, with the room it opens from and the name
 * and picture of its L1 row. Built once per game from `source.l2Index` and the L1 of each indexed room, so peers,
 * Browse and links all read one list (the prototype harvested the whole L2 tree at load, Q0 S07; this reads only the
 * rows). A record with no L1 name shows its key.
 */
import { useEffect, useState } from 'react';
import type { FloorSource } from '../data/floorSource';
import type { FloorL2Index } from '@/lib/floor/types';

export interface DirEntry {
  room: string;
  rowId: string;
  kind: string;
  key: string;
  name: string;
  image?: string;
}

export interface Directory {
  gameId: string;
  index: FloorL2Index;
  entries: DirEntry[];
  /** Room titles by room id. */
  rooms: Record<string, string>;
}

export const dirKey = (kind: string, key: string): string => `${kind}\u0000${key}`;

export function findEntry(dir: Directory | null, kind: string, key: string): DirEntry | undefined {
  return dir?.entries.find((e) => e.kind === kind && e.key === key);
}

/** Records of the same kind opened from the same room, in row order (the pager's peers). */
export function peersOf(dir: Directory | null, room: string, kind: string, key: string): DirEntry[] {
  if (!dir) return [];
  const seen = new Set<string>();
  const out: DirEntry[] = [];
  for (const e of dir.entries) {
    if (e.room !== room || e.kind !== kind || seen.has(e.key)) continue;
    seen.add(e.key);
    out.push(e);
  }
  return out.some((e) => e.key === key) ? out : [];
}

const cache = new WeakMap<FloorSource, Map<string, Promise<Directory>>>();

async function build(source: FloorSource, gameId: string): Promise<Directory> {
  const ix = await source.l2Index(gameId);
  const index: FloorL2Index = ix.ok ? ix.data : {};
  const rooms: Record<string, string> = {};
  const entries: DirEntry[] = [];
  await Promise.all(Object.keys(index).map(async (room) => {
    const l1 = await source.l1(gameId, room);
    const rows = l1.ok && l1.data ? l1.data.rows : [];
    if (l1.ok && l1.data) rooms[room] = l1.data.title;
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ids = Object.keys(index[room]);
    const order = new Map(rows.map((r, i) => [r.id, i]));
    ids.sort((a, b) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9));
    for (const rowId of ids) {
      const row = byId.get(rowId);
      for (const t of index[room][rowId]) {
        entries.push({ room, rowId, kind: t.kind, key: t.key, name: row?.name ?? t.key, ...(row?.image ? { image: source.mediaUrl(gameId, row.image) } : {}) });
      }
    }
  }));
  const roomOrder = Object.keys(index);
  entries.sort((a, b) => roomOrder.indexOf(a.room) - roomOrder.indexOf(b.room));
  return { gameId, index, entries, rooms };
}

/** The directory, or null while it loads. Cached per source and game for the session. */
export function useDirectory(source: FloorSource, gameId: string): Directory | null {
  const [dir, setDir] = useState<Directory | null>(null);
  useEffect(() => {
    let live = true;
    const forSource = cache.get(source) ?? new Map<string, Promise<Directory>>();
    cache.set(source, forSource);
    let p = forSource.get(gameId);
    if (!p) { p = build(source, gameId); forSource.set(gameId, p); }
    p.then((d) => { if (live) setDir(d); }, () => { if (live) setDir({ gameId, index: {}, entries: [], rooms: {} }); });
    return () => { live = false; };
  }, [source, gameId]);
  return dir && dir.gameId === gameId ? dir : null;
}
