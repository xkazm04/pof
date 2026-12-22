'use client';

/**
 * The game's record directory for the Desk: every L2 page the index knows, with the room it opens from and the name
 * and picture of its L1 row, so peers, Browse and links all read one list. `source.directory` answers it in one read;
 * a source without it (the fixtures) is asked for the L1 of each indexed room. A record with no name shows its key.
 * Pictures come at thumbnail size (`THUMB`).
 */
import { useEffect, useMemo, useState } from 'react';
import type { FloorDirectory } from '@/lib/floor/model/directory';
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
  /** Why the list could not be read; its `entries` are then empty, which does not mean the game has no records. */
  failed?: string;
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

/** The widest a directory picture is drawn at (Browse rows, link chips), CSS px. */
const THUMB = 48;

/** One list per answer: the cache hands out the same object while nothing changed, so the list keeps its identity too. */
const built = new WeakMap<FloorDirectory, Directory>();

function fromAnswer(source: FloorSource, gameId: string, d: FloorDirectory): Directory {
  const had = built.get(d);
  if (had) return had;
  const entries: DirEntry[] = [];
  for (const room of Object.keys(d.index)) {
    for (const [rowId, name, image] of d.rows[room] ?? []) {
      for (const t of d.index[room][rowId] ?? []) {
        entries.push({ room, rowId, kind: t.kind, key: t.key, name: name || t.key, ...(image ? { image: source.mediaUrl(gameId, image, { w: THUMB }) } : {}) });
      }
    }
  }
  const dir: Directory = { gameId, index: d.index, entries, rooms: d.rooms };
  built.set(d, dir);
  return dir;
}

const unread = (gameId: string, failed: string): Directory => ({ gameId, index: {}, entries: [], rooms: {}, failed });

/** Room by room, for a source with no directory of its own. */
async function harvest(source: FloorSource, gameId: string): Promise<Directory> {
  const ix = await source.l2Index(gameId);
  if (!ix.ok) return unread(gameId, ix.error);
  const index: FloorL2Index = ix.data;
  const answer: FloorDirectory = { index, rooms: {}, rows: {} };
  await Promise.all(Object.keys(index).map(async (room) => {
    const l1 = await source.l1(gameId, room);
    const rows = l1.ok && l1.data ? l1.data.rows : [];
    if (l1.ok && l1.data) answer.rooms[room] = l1.data.title;
    const listed = new Set(rows.map((r) => r.id));
    answer.rows[room] = [
      ...rows.filter((r) => index[room][r.id]).map((r): FloorDirectory['rows'][string][number] => (r.image ? [r.id, r.name, r.image] : [r.id, r.name])),
      ...Object.keys(index[room]).filter((id) => !listed.has(id)).map((id): FloorDirectory['rows'][string][number] => [id]),
    ];
  }));
  return fromAnswer(source, gameId, answer);
}

async function read(source: FloorSource, gameId: string): Promise<Directory> {
  if (!source.directory) return harvest(source, gameId);
  const d = await source.directory(gameId);
  return d.ok ? fromAnswer(source, gameId, d.data) : unread(gameId, d.error);
}

/**
 * The directory, or null while it first loads; the one on the page stays until a newer one is here, also when a refresh
 * fails. `failed` is set only when there is none to keep; a new `attempt` reads it again.
 */
export function useDirectory(source: FloorSource, gameId: string, attempt = 0): Directory | null {
  const [dir, setDir] = useState<Directory | null>(null);
  useEffect(() => {
    let live = true;
    const keep = (d: Directory) => setDir((was) => {
      if (was?.gameId === gameId && !was.failed) return was;
      const held = source.peek?.directory(gameId);
      return held ? fromAnswer(source, gameId, held) : d;
    });
    read(source, gameId).then(
      (d) => { if (live) { if (d.failed) keep(d); else setDir(d); } },
      (e: unknown) => { if (live) keep(unread(gameId, e instanceof Error ? e.message : String(e))); },
    );
    return () => { live = false; };
  }, [source, gameId, attempt]);
  const mine = dir?.gameId === gameId;
  const held = useMemo(() => {
    const d = mine ? undefined : source.peek?.directory(gameId);
    return d ? fromAnswer(source, gameId, d) : null;
  }, [mine, source, gameId]);
  return mine ? dir : held;
}
