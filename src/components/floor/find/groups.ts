/**
 * Find's results as the page shows them: grouped by room (rooms first or wherever their best match ranks), a few of
 * each with the full count, and one flat list of what the arrow keys walk: suggestions, hits and "show all" rows.
 */
import type { FindDoc, FindKind } from './docs';
import type { GameIndex, SearchPlace } from './engine';
import { STATE_WORDS, filterText, openFilter, parseQuery } from './query';
import { norm } from './text';
import { encodeAt } from '@/lib/floor/url';

export type FindScope = '' | FindKind;
export interface FindGroup { key: string; label: string; game: string; gameTitle: string; symbol?: string; total: number; best: number; docs: FindDoc[] }
export interface FindResults { groups: FindGroup[]; total: number; rooms: number; perKind: Record<FindKind, number>; read: { from: string; to: string }[] }

export type FindItem =
  | { is: 'hit'; doc: FindDoc }
  | { is: 'more'; group: string; label: string }
  | { is: 'filter'; query: string; code: string; label: string };
/** One name per line of the list, so a selection stays on its result while more of them stream in. */
export const itemKey = (it: FindItem): string => (it.is === 'hit' ? `${it.doc.g}:${it.doc.kind}:${encodeAt(it.doc.at) ?? ''}:${it.doc.id}` : it.is === 'more' ? `more:${it.group}` : it.code);
/** The same line for the same record, so a row that did not change is not drawn again. */
const hits = new WeakMap<FindDoc, FindItem>();
const hitOf = (doc: FindDoc): FindItem => { let it = hits.get(doc); if (!it) { it = { is: 'hit', doc }; hits.set(doc, it); } return it; };
export interface FindSection { key: string; label: string; aside?: string; symbol?: string; items: FindItem[] }

export const ROOMS = 'rooms';
const FULL = 60;

export function findAll(indexes: readonly GameIndex[], q: string, here: SearchPlace, opts: { scope?: FindScope; onlyHere?: boolean } = {}): FindResults {
  const query = parseQuery(q);
  const groups = new Map<string, FindGroup>();
  const perKind: Record<FindKind, number> = { area: 0, row: 0, lore: 0, hall: 0, canon: 0 };
  const canon = new Set<string>();
  const read = new Map<string, string>();
  const rooms: { doc: FindDoc; score: number }[] = [];
  let sure = false;
  for (const ix of indexes) {
    if (opts.onlyHere && ix.gameId !== here.gameId) continue;
    const hits = ix.search(query, here);
    // A guess at the spelling only counts while no game holds the word as typed.
    const guess = hits.read.size > 0;
    if (!guess && hits.order.length && !sure) { sure = true; if (read.size) { read.clear(); groups.clear(); rooms.length = 0; canon.clear(); perKind.area = perKind.row = perKind.lore = perKind.hall = perKind.canon = 0; } }
    if (guess && sure) continue;
    for (const [from, to] of hits.read) if (hits.order.length && !read.has(from)) read.set(from, to);
    const local = new Map<string, FindGroup>();
    let near: FindGroup | undefined;
    for (let i = 0; i < hits.order.length; i++) {
      const doc = ix.docs[hits.order[i]];
      if (doc.kind === 'canon') {
        const key = JSON.stringify([doc.series, doc.id]);
        if (canon.has(key)) continue;
        canon.add(key);
      }
      perKind[doc.kind]++;
      if (opts.scope && doc.kind !== opts.scope) continue;
      if (doc.kind === 'area') { rooms.push({ doc, score: hits.score[hits.order[i]] }); continue; }
      let g = near?.label === doc.where ? near : local.get(doc.where);
      if (!g) {
        g = { key: `${ix.gameId}|${doc.where}`, label: doc.where, game: ix.gameId, gameTitle: doc.gameTitle, ...(doc.symbol ? { symbol: doc.symbol.key } : {}), total: 0, best: hits.score[hits.order[i]], docs: [] };
        local.set(doc.where, g);
        groups.set(g.key, g);
      }
      near = g;
      g.total++;
      if (g.docs.length < FULL) g.docs.push(doc);
    }
  }
  if (rooms.length) {
    rooms.sort((a, b) => b.score - a.score);
    groups.set(ROOMS, { key: ROOMS, label: 'Rooms', game: '', gameTitle: '', total: rooms.length, best: rooms[0].score, docs: rooms.slice(0, FULL).map((r) => r.doc) });
  }
  const list = [...groups.values()].sort((a, b) => b.best - a.best);
  const scoped = opts.scope ? perKind[opts.scope] : Object.values(perKind).reduce((sum, count) => sum + count, 0);
  return { groups: list, total: scoped, rooms: list.length, perKind, read: [...read].map(([from, to]) => ({ from, to })) };
}

/** How many of a group show before "Show all": more when there are few groups. */
const share = (n: number, first: boolean) => (n === 1 ? 14 : n < 4 ? 7 : first ? 6 : 4);
const MAX_GROUPS = 8;

export function sectionsOf(r: FindResults, open: ReadonlySet<string>): FindSection[] {
  const shown = open.has('*') ? r.groups : r.groups.slice(0, MAX_GROUPS);
  const out = shown.map((g, i): FindSection => {
    const some = open.has(g.key) ? FULL : share(r.groups.length, i === 0);
    const docs = g.total <= some + 1 ? g.docs.slice(0, some + 1) : g.docs.slice(0, some);
    const items: FindItem[] = docs.map(hitOf);
    if (g.total > docs.length && !open.has(g.key)) items.push({ is: 'more', group: g.key, label: `${g.total > FULL ? `Show the first ${FULL} of ${g.total.toLocaleString('en-US')}` : `Show all ${g.total}`} in ${g.label}` });
    return { key: g.key, label: g.label, aside: g.total.toLocaleString('en-US'), ...(g.symbol ? { symbol: g.symbol } : {}), items };
  });
  const rest = r.groups.length - shown.length;
  if (rest > 0) out.push({ key: '*', label: '', items: [{ is: 'more', group: '*', label: `Show ${rest} more ${rest === 1 ? 'room' : 'rooms'} with matches` }] });
  return out;
}

/** Completions for the filter at the end of the query: rooms after `in:`, columns after `missing:`, and so on. */
export function completions(q: string, indexes: readonly GameIndex[], gameId: string): FindItem[] {
  const open = openFilter(q);
  if (!open) return [];
  const own = indexes.find((x) => x.gameId === gameId);
  const values = new Map<string, string>();
  const state = (STATE_WORDS as readonly string[]).includes(open.word);
  if (open.word === 'game') for (const ix of indexes) values.set(ix.gameId, ix.docs[0]?.gameTitle ?? ix.gameId);
  else if (state) {
    const tables = new Set<object>(); // a room's records share one table of columns
    for (const d of own?.docs ?? []) if (d.cover && !tables.has(d.cover.facets)) { tables.add(d.cover.facets); for (const f of d.cover.facets) values.set(f.label.toLowerCase(), f.label); }
  } else if (open.word === 'type') for (const t of new Set((own?.docs ?? []).map((d) => d.type))) values.set(t.toLowerCase(), t);
  else for (const d of own?.areas ?? []) if (d.type === 'Room') values.set(d.name.toLowerCase(), d.name);
  const hit = [...values].filter(([v, label]) => norm(v).startsWith(open.value) || norm(label).startsWith(open.value));
  // A value already typed, or the only one it can become, changes nothing: the results are that answer.
  if (hit.length < 2 || hit.some(([v]) => norm(v) === open.value)) return [];
  return hit.slice(0, 7).map(([v, label]) => { const code = filterText(open.word, v); return { is: 'filter', query: `${open.head}${code} `, code, label }; });
}

/** Filters worth knowing, each one a query that has an answer in this game. */
export function tips(ix: GameIndex | undefined, room: string | undefined, games: readonly { id: string; title: string }[]): { query: string; means: string }[] {
  const out: { query: string; means: string }[] = [];
  if (!ix) return out;
  if (room) out.push({ query: filterText('in', room.toLowerCase()), means: 'only this room' });
  const has = (q: string) => ix.any(parseQuery(q).filters);
  const column = ['missing:art', 'missing:animations', 'missing:audio', 'missing'].find(has);
  if (column) out.push({ query: column, means: column === 'missing' ? 'records with something missing' : `no ${column.slice(8)} yet` });
  if (has('incomplete')) out.push({ query: 'incomplete', means: 'started, not finished' });
  const types = new Set(ix.docs.map((d) => d.type));
  const type = ['Quest', 'Enemy', 'Character', 'Weapon', 'Arena', 'Act'].find((t) => types.has(t));
  if (type) out.push({ query: filterText('type', type.toLowerCase()), means: 'one kind of record' });
  const other = games.find((g) => g.id !== ix.gameId);
  if (other) out.push({ query: `game:${other.id}`, means: other.title });
  return out.slice(0, 4);
}

/**
 * Before a word is typed: where you were, what waits for you, every room. `waiting`: the Hall's queue as documents, or
 * why there is none; left out, the index's own marks are read.
 */
export function homeSections(ix: GameIndex | undefined, recent: readonly FindDoc[], scope: FindScope, waiting?: readonly FindDoc[] | 'checking' | 'unread'): FindSection[] {
  const out: FindSection[] = [];
  const list = (docs: readonly FindDoc[]): FindItem[] => docs.map(hitOf);
  if (recent.length) out.push({ key: 'recent', label: 'Recent', items: list(recent) });
  if (!ix || scope) return out;
  const waits = typeof waiting === 'string' ? [] : waiting ?? ix.docs.filter((d) => d.waits);
  if (typeof waiting === 'string') out.push({ key: 'waits', label: 'Waiting for you', aside: waiting === 'checking' ? 'Checking\u2026' : 'Could not be checked', items: [] });
  if (waits.length) out.push({ key: 'waits', label: 'Waiting for you', aside: String(waits.length), items: [...list(waits.slice(0, 3)), ...(waits.length > 3 ? list([hallDoc(ix)]) : [])] });
  // Rooms with something in them first; the plan's own order within each.
  const rank = (d: FindDoc) => (d.symbol?.v === '' ? 0 : d.symbol?.v === 'plan' ? 1 : 2);
  const rooms = [...ix.areas].sort((a, b) => rank(a) - rank(b));
  if (rooms.length) out.push({ key: ROOMS, label: 'Rooms', aside: String(rooms.length), items: list(rooms) });
  return out;
}

const hallDoc = (ix: GameIndex): FindDoc => ({
  kind: 'hall', g: ix.gameId, gameTitle: ix.docs[0]?.gameTitle ?? ix.gameId, id: 'hall', name: 'The Hall', sub: 'Everything that waits for an answer', type: 'Hall', at: { layer: 'hall' }, where: 'The Hall',
});


