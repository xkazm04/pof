/**
 * What the Stripboard can select, and how a selection is addressed in the URL (`at=<room>/<kind>:<key>`,
 * `LORE_SELECTION_KINDS` in `@/lib/floor/url`): a row (`cast|place|thread|faction:<id>`), a story event
 * (`event:<id>`, the prototype's `ev:<index>` made stable), a named hole (`hole:<id>`) or a stretch (`act:<act>`).
 * `<row id>/record` is the same row opened as its full record (`LoreRecord`).
 * Also: which L2 page a row, event or stretch opens, read from the L2 index (never guessed).
 */
import type { FloorL2Index } from '@/lib/floor/types';
import type { LoreEvent } from '@pof-std/contracts';
import type { Board, Row, Sec } from '@/lib/floor/lore/model';

export type Sel =
  | { t: 'row'; n: number; f?: string; i?: number; rec?: boolean }
  | { t: 'ev'; i: number }
  | { t: 'hole'; id: string }
  | { t: 'act'; act: string };

export type LoreSelectionKind = 'cast' | 'place' | 'thread' | 'faction' | 'event' | 'hole' | 'act';
export interface LoreSelection { kind: LoreSelectionKind; key: string }

const KIND_OF_SEC: Readonly<Record<Sec, LoreSelectionKind>> = { cast: 'cast', places: 'place', threads: 'thread', factions: 'faction' };

const RECORD = '/record';
/** The address of a row's full record. */
export const recordAddress = (r: Row): LoreSelection => ({ kind: KIND_OF_SEC[r.sec], key: r.id + RECORD });

export function toAddress(b: Board, s: Sel | null): LoreSelection | null {
  if (!s) return null;
  if (s.t === 'row') { const r = b.rows[s.n]; return r ? { kind: KIND_OF_SEC[r.sec], key: s.rec ? r.id + RECORD : r.id } : null; }
  if (s.t === 'ev') { const e = b.ev[s.i]; return e ? { kind: 'event', key: e.id } : null; }
  if (s.t === 'hole') return { kind: 'hole', key: s.id };
  return { kind: 'act', key: s.act };
}

export function fromAddress(b: Board, a: LoreSelection | null | undefined): Sel | null {
  if (!a) return null;
  if (a.kind === 'event') { const i = b.evIndex.get(a.key); return i == null ? null : { t: 'ev', i }; }
  if (a.kind === 'hole') return b.holeRows.has(a.key) ? { t: 'hole', id: a.key } : null;
  if (a.kind === 'act') return b.run[a.key] ? { t: 'act', act: a.key } : null;
  const r = b.byKey.get(`${a.kind}:${a.key}`);
  if (r) return { t: 'row', n: r.n };
  const rec = a.key.endsWith(RECORD) ? b.byKey.get(`${a.kind}:${a.key.slice(0, -RECORD.length)}`) : undefined;
  return rec ? { t: 'row', n: rec.n, rec: true } : null;
}

export const sameAddress = (x: LoreSelection | null, y: LoreSelection | null | undefined): boolean =>
  (!x && !y) || (!!x && !!y && x.kind === y.kind && x.key === y.key);

/** An L2 page to open: `onOpen(room, kind, key)`. */
export type L2Target = readonly [room: string, kind: string, key: string];

function lookup(ix: FloorL2Index | null, room: string, id: string | undefined, kind?: string): L2Target | null {
  if (!ix || !id) return null;
  const hit = ix[room]?.[id]?.find((x) => !kind || x.kind === kind);
  return hit ? [room, hit.kind, hit.key] : null;
}

export function l2ForRow(ix: FloorL2Index | null, r: Row): L2Target | null {
  if (r.sec === 'cast' && r.raw.l1) return lookup(ix, r.raw.l1.node, r.raw.l1.id, 'character');
  if (r.sec === 'places' && r.raw.l1) return lookup(ix, r.raw.l1.node, r.raw.l1.id);
  return null;
}

export function l2ForAct(ix: FloorL2Index | null, act: string): L2Target | null {
  return lookup(ix, 'acts', `act:${act}`, 'questmap');
}

export function l2ForEvent(ix: FloorL2Index | null, t: LoreEvent): L2Target | null {
  for (const [room, id] of [['acts', t.l1Id], ['quests', t.l1Id], ['acts', t.alsoL1Id], ['quests', t.alsoL1Id]] as const) {
    const hit = lookup(ix, room, id);
    if (hit) return hit;
  }
  return t.act !== 'before' ? l2ForAct(ix, t.act) : null;
}

/** Class names from a CSS module, skipping falsy entries. */
export function cx(styles: Readonly<Record<string, string>>, ...names: (string | false | null | undefined)[]): string {
  return names.filter((n): n is string => !!n).map((n) => styles[n] ?? '').filter(Boolean).join(' ');
}
