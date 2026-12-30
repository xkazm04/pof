/**
 * What Find last read of each game, part by part, and what waits for the owner in it. A part that could not be read
 * again keeps its last answer here; a part the server no longer has is dropped. What waits is the Hall's own queue,
 * without what this visit already recorded, and it is unknown (`checking`) from a write until the Hall is read again.
 */
import type { FloorHall, FloorL0, FloorL1, FloorL2Index, FloorLore } from '@/lib/floor/types';
import type { Result } from '@/types/result';
import type { FloorSource } from '../data/floorSource';
import { buildDocket, queueOf, recordedNow } from '../hall/docket';
import { hallMemory } from '../hall/hallMemory';
import { hallDocs, headOf, type Places } from './docs';
import type { GameIndex } from './engine';
import type { CanonRow } from '@/lib/series/wire';

/** `l2`, `lore`, `story`, `combat`, `hall` or `room:<id>`. */
export type Part = string;
export interface Kept {
  source: FloorSource;
  l0: FloorL0;
  rooms: Map<string, FloorL1 | null>;
  l2Index?: FloorL2Index;
  lore?: FloorLore | null;
  canon?: { series: string; rows: CanonRow[] };
  /** Which of the places beside the rooms the game has. */
  places: Places;
  hall?: FloorHall;
  /** When each part held was last read. */
  good: Map<Part, number>;
  /** The parts whose last read failed. */
  failed: Set<Part>;
  /** The whole game could not be opened to be read again. */
  shut: boolean;
  /** Writes heard of; an answer asked before the newest one says nothing about what waits now. */
  gen: number;
  checking: boolean;
  index?: GameIndex;
  /** Where the Hall's documents begin in the index. */
  hallMark?: number;
}

export type Waits = readonly string[] | 'checking' | 'unread';
/** What of a game is shown although it could not be refreshed: how many parts (0 = all of it) and the oldest one's time. */
export interface Old { parts: number; since: number }

/** Takes one answer: a new value, a part that is gone, or a failure that leaves the last one. */
export function take<T>(k: Kept, part: Part, r: Result<T, string>, set: (v: T | undefined) => void): void {
  if (r.ok) { set(r.data); k.good.set(part, Date.now()); k.failed.delete(part); return; }
  if ((r as { gone?: boolean }).gone) { set(undefined); k.good.delete(part); k.failed.delete(part); return; }
  k.failed.add(part);
}

export function waitsOf(gameId: string, k: Kept): Waits {
  if (k.checking) return k.failed.has('hall') ? 'unread' : 'checking';
  if (!k.hall) return k.failed.has('hall') ? 'unread' : [];
  const d = buildDocket(k.hall, k.l0);
  const sent = hallMemory.of(gameId).log.filter((l) => l.status === 'recorded' && !l.stays);
  return queueOf(d, new Set(recordedNow(d, sent).keys())).map((e) => e.id);
}

export function oldOf(k: Kept): Old | undefined {
  const times = (k.shut ? [...k.good.values()] : [...k.failed].flatMap((p) => k.good.get(p) ?? []));
  return times.length ? { parts: k.shut ? 0 : times.length, since: Math.min(...times) } : undefined;
}

/** Puts the Hall's documents at the end of the index, in place of the ones it held. In one go: a Hall is small. */
export function putHall(gameId: string, k: Kept, index: GameIndex): void {
  if (k.hallMark !== undefined && k.index === index) index.truncate(k.hallMark);
  k.hallMark = index.docs.length;
  k.index = index;
  if (!k.hall) return;
  const waits = waitsOf(gameId, k);
  const steps = hallDocs(headOf(gameId, k.l0), k.hall, new Set(typeof waits === 'string' ? [] : waits), index.add);
  while (!steps.next().done);
}
