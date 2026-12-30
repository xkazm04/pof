/**
 * What Find can find, as documents: rooms, their records, cards and facts, the names of the lore, and what waits in
 * the Hall, each with the place it opens. Pure: a read model in, documents out. A record opens its own page (L2) when
 * the game's page index names one, whatever its kind; otherwise it opens its room, and says so.
 */
import type { FloorAt, HallKind } from '@/lib/floor/url';
import { COMBAT_ROOM } from '@/lib/floor/combat/room';
import { STORY_ROOM } from '@/lib/floor/story/room';
import type { Facet, FloorHall, FloorL0, FloorL0Area, FloorL1, FloorL2Index, FloorLore, Row } from '@/lib/floor/types';
import { AREA_STATE, isSettled } from '@/lib/floor/states';
import { KIND_LABEL } from '../l2/labels';
import { buildBoard } from '@/lib/floor/lore/model';
import { holeTitle } from '@/lib/floor/lore/holes';
import { holeAsk } from '@/lib/floor/lore/words';
import { plainName } from '@/lib/floor/lore/plain';
import { summarize } from '../plan/summary';
import { symbolFor, variantFor, type ArtVariant } from '../plan/symbols';
import { CARRY_ROOM } from '@/lib/series/wire';
import type { CanonRow } from '@/lib/series/wire';

export type FindKind = 'area' | 'row' | 'lore' | 'hall' | 'canon';
export interface FindDoc {
  kind: FindKind;
  g: string;
  gameTitle: string;
  id: string;
  name: string;
  /** One line of context under the name. */
  sub: string;
  /** What it is, in one word ("Room", "Character", "Decision"). */
  type: string;
  at: FloorAt;
  series?: string;
  /** The room it belongs to ("Characters", "Codex / lore", "The Hall"); its group in the results. */
  where: string;
  note?: string;
  /** The agent's draft that waits for the owner, also on a decision answered before: shown as a draft, never as the answer. */
  draft?: string;
  answer?: string;
  symbol?: { key: string; v: ArtVariant };
  /** The game's own picture (a game path, for the media route). */
  image?: string;
  /** A room's own pictures, for its preview. */
  images?: string[];
  /** The record's coverage, as the room's table shows it (shared, not copied: `coverageOf` reads it). */
  cover?: { facets: readonly Facet[]; of: Row['coverage'] };
  /** Waits for the owner's answer. */
  waits?: boolean;
}

/** What the index reads of a document, best first; `fields` are short values many records share. */
export interface DocText { also?: string; fields?: readonly string[]; tail?: string; path: readonly string[] }
export type Emit = (d: FindDoc, text: DocText) => void;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const coverageOf = (d: FindDoc): { label: string; state: string }[] =>
  d.cover ? d.cover.facets.map((f) => ({ label: f.label, state: d.cover?.of[f.key] ?? 'unknown' })) : [];

export interface GameHead { gameId: string; title: string; wing: ReadonlyMap<string, string>; areas: ReadonlyMap<string, FloorL0Area> }
export function headOf(gameId: string, l0: FloorL0): GameHead {
  return { gameId, title: l0.meta.title, wing: new Map(l0.groups.map((g) => [g.id, g.label])), areas: new Map(l0.areas.map((a) => [a.id, a])) };
}

export function* canonDocs(h: GameHead, series: NonNullable<FloorL0['series']>, rows: readonly CanonRow[], emit: Emit): Generator<void> {
  for (const row of rows) {
    const carry = row.carry[h.gameId];
    if (row.from.game !== h.gameId && (!carry || carry.state === 'not expected')) continue;
    emit({
      kind: 'canon', g: h.gameId, gameTitle: h.title, id: row.id, series: series.id,
      name: row.says, sub: `${series.title} · ${row.kind}`, type: 'Canon', where: `Canon · ${series.title}`,
      at: { layer: 'room', room: CARRY_ROOM }, note: carry?.says !== row.says ? carry?.says : undefined,
    }, {
      fields: [row.kind, row.weight, series.title, ...row.about],
      tail: [row.quote, ...(row.outcomes?.map((outcome) => outcome.says) ?? []), carry?.says].filter(Boolean).join(' '),
      path: ['canon', series.title, h.title, h.gameId],
    });
    yield;
  }
}

export function areaDocs(h: GameHead, l0: FloorL0, emit: Emit): void {
  for (const a of l0.areas) {
    const s = summarize(a, l0.images);
    const wing = h.wing.get(a.group) ?? a.group;
    const figure = s.valueText ? `${s.valueText} ${s.unit}`.trim() : AREA_STATE[a.state].word;
    emit({
      kind: 'area', g: h.gameId, gameTitle: h.title, id: a.id, name: a.label, sub: `${wing} \u00B7 ${figure}`, type: 'Room', at: { layer: 'room', room: a.id }, where: a.label,
      note: s.state === 'partial' ? s.isNot : s.sub && s.sub !== s.unit ? cap(s.sub) : undefined, symbol: { key: symbolFor(a), v: variantFor(a.state) },
      ...(s.images.length ? { images: s.images.slice(0, 6).map((i) => i.path) } : {}),
    }, { fields: [wing, AREA_STATE[a.state].word], tail: a.note, path: [h.title, h.gameId, 'room'] });
  }
}

/** The places beside the rooms that a game may have, listed by name like a room. */
export interface Places { combat?: boolean; story?: boolean }
const PLACES = [
  { has: 'combat', room: COMBAT_ROOM, name: 'Combat lab', sub: 'How long each weapon takes to kill each enemy' },
  { has: 'story', room: STORY_ROOM, name: 'Story map', sub: 'Every quest on one board' },
] as const;

export function placeDocs(h: GameHead, has: Places, emit: Emit): void {
  for (const p of PLACES) {
    if (!has[p.has]) continue;
    emit({ kind: 'area', g: h.gameId, gameTitle: h.title, id: p.room, name: p.name, sub: p.sub, type: 'Place', at: { layer: 'room', room: p.room }, where: p.name }, { path: [h.title, h.gameId] });
  }
}

/** Row keys that are not words about the record. */
const NOT_A_FIELD = new Set(['id', 'name', 'subtitle', 'image', 'imageFrom', 'coverage', 'detail', 'order', 'syn']);

export function* roomDocs(h: GameHead, c: FloorL1, l2: FloorL2Index, emit: Emit): Generator<void> {
  const area = h.areas.get(c.node);
  const where = area?.label ?? c.title;
  const owner = c.facets.filter((f) => f.group !== 'step');
  const pages = l2[c.node] ?? {};
  const symbol = area ? { key: symbolFor(area), v: '' as const } : undefined;
  const path = [where, c.node, h.title, h.gameId];
  const home: FloorAt = { layer: 'room', room: c.node };
  const open = (id: string): { at: FloorAt; type?: string } => {
    const p = pages[id]?.[0];
    return p ? { at: { layer: 'item', room: c.node, kind: p.kind, key: p.key }, type: p.kind === 'zone' && /arena/i.test(c.node) ? 'Arena' : KIND_LABEL[p.kind] } : { at: home };
  };
  const base = { kind: 'row' as const, g: h.gameId, gameTitle: h.title, where, ...(symbol ? { symbol } : {}) };
  for (const r of c.rows) {
    const { at, type } = open(r.id);
    const fields: string[] = [];
    if (r.subtitle) fields.push(r.subtitle);
    for (const k in r) { const v = NOT_A_FIELD.has(k) ? undefined : r[k]; if (typeof v === 'string') fields.push(v); else if (typeof v === 'number') fields.push(String(v)); }
    const doc: FindDoc = { ...base, id: r.id, name: r.name, sub: r.subtitle ?? '', type: type ?? (r.kind ? cap(r.kind.replace(/-/g, ' ')) : 'Entry'), at, cover: { facets: owner, of: r.coverage } };
    if (r.image) doc.image = r.image;
    emit(doc, { fields, tail: r.detail ? Object.values(r.detail).join(' ') : undefined, path });
    yield;
  }
  const seen = new Set(c.rows.map((r) => r.id));
  for (const [i, card] of (c.cards ?? []).entries()) {
    const id = [card.key, `c${i}`].find((x) => x !== undefined && pages[x]) ?? `c${i}`;
    if (seen.has(id)) continue;
    const { at, type } = open(id);
    emit({ ...base, id, name: card.title, sub: card.question ?? card.body, type: type ?? 'Decision', at, note: card.body }, { fields: [card.state], tail: `${card.question ?? ''} ${card.body}`, path });
    yield;
  }
  for (const [i, f] of (c.facts ?? []).entries()) {
    const value = f.value === undefined ? '' : `${f.value}${f.unit ? ` ${f.unit}` : ''}`;
    emit({ ...base, id: `fact:${i}`, name: value ? `${f.label}: ${value}` : f.label, sub: value ? f.note ?? '' : f.note ?? 'Not measured', type: 'Fact', at: open(`f${i}`).at, ...(f.note ? { note: f.note } : {}) }, { fields: f.kind ? [f.kind] : [], tail: f.note, path });
    yield;
  }
}

export function* loreDocs(h: GameHead, lore: FloorLore, emit: Emit): Generator<void> {
  const codex = h.areas.get('codex');
  const where = 'Lore';
  // A thread or a faction has a page only here: its full record (`<id>/record`). The rest select their row on the board.
  const add = (kind: string, id: string, name: string, type: string, sub: string, tail?: string, stored?: string) =>
    emit({ kind: 'lore', g: h.gameId, gameTitle: h.title, id, name: plainName(name), sub, type, at: { layer: 'item', room: 'codex', kind, key: kind === 'thread' || kind === 'faction' ? `${id}/record` : id }, where, ...(tail ? { note: tail } : {}), ...(codex ? { symbol: { key: symbolFor(codex), v: '' as const } } : {}) },
      { fields: [sub], tail: [tail, stored].filter(Boolean).join(' ') || undefined, path: ['lore', 'codex', where, h.title, h.gameId] });
  for (const c of lore.characters) { add('cast', c.id, c.name, 'Lore', cap(c.kind.replace(/-/g, ' '))); yield; }
  for (const p of lore.places) { add('place', p.id, p.name, 'Place', cap(p.kind.replace(/-/g, ' '))); yield; }
  for (const f of lore.factions) { add('faction', f.id, f.name, 'Faction', 'Faction'); yield; }
  for (const t of lore.threads) { add('thread', t.id, t.label, 'Thread', 'Story thread', t.note); yield; }
  for (const e of lore.timeline) { add('event', e.id, e.label, 'Event', `Story event, ${e.state}`); yield; }
  if (!lore.gaps.length) return;
  // A hole is called what the board calls it; the words the agent stored find it too.
  const board = buildBoard(lore);
  for (const x of lore.gaps) { add('hole', x.id, holeTitle(board, x), 'Open hole', cap(holeAsk(x.kind)), undefined, x.title); yield; }
}

const STUDIO: Readonly<Record<string, string>> = { 'waiting-on-you': 'waits for your pick', answered: 'answered', 'new-round': 'a new round is in', 'with-agent': 'with the agent', generating: 'the council is working' };
const CASTING: Readonly<Record<string, string>> = { picked: 'voice cast', temp: 'a stand-in voice', open: 'no voice yet' };

/** `waits`: the matters in the Hall's own queue (`buildDocket`), so Find, the switcher and the Hall count the same things. */
export function* hallDocs(h: GameHead, hall: FloorHall, waits: ReadonlySet<string>, emit: Emit): Generator<void> {
  const add = (kind: HallKind, id: string, name: string, type: string, sub: string, rest: { note?: string; tail?: string; fields?: string[]; draft?: string; answer?: string }) =>
    emit({ kind: 'hall', g: h.gameId, gameTitle: h.title, id, name, sub, type, at: { layer: 'hall', item: { kind, id } }, where: 'The Hall', ...(rest.note ? { note: rest.note } : {}), ...(waits.has(id) ? { waits: true } : {}), ...(rest.draft ? { draft: rest.draft } : rest.answer ? { answer: rest.answer } : {}) },
      { fields: rest.fields, tail: rest.tail, path: ['the hall', type, h.title, h.gameId] });
  for (const d of hall.decisions) { add('decision', d.id, d.label, 'Decision', `${d.areaLabel} \u00B7 ${d.stateLabel}`, { note: d.question, draft: isSettled(d.state) ? undefined : d.proposal, answer: d.answer, fields: [d.areaLabel, d.stateLabel], tail: `${d.question} ${d.proposal ?? ''} ${d.answer ?? ''}` }); yield; }
  for (const e of hall.explorations) { add('exploration', e.id, e.question, 'Art round', `Art and motion \u00B7 ${STUDIO[e.studioStatus] ?? e.studioStatus.replace(/-/g, ' ')}`, {}); yield; }
  for (const v of hall.voice) { add('voice', v.id, v.name, 'Casting', `Voice casting \u00B7 ${CASTING[v.state]}`, { note: v.question, fields: v.role ? [v.role] : [] }); yield; }
  for (const o of hall.operations) { add('operation', o.id, o.title, 'Operation', o.open ? 'Open' : 'Settled', { note: o.detail, tail: o.detail }); yield; }
}
