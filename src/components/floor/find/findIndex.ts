/**
 * Find's index and ranking (port of the prototype's `catalog.js` `indexArea` / `compile` / `search` / `excerpt`):
 * one document per area, L1 row (opening its L2 when it has one), lore name and Hall matter, each with the place it
 * opens. Pure: read models in, ranked hits out. Search syntax: words, quoted phrases, `game:`, `room:`, state words
 * (`incomplete`, `missing`, `unknown`, `done`, `partial`) and `<state>:<facet>` (`missing:art`).
 */
import type { FloorAt } from '@/lib/floor/url';
import type { FloorHall, FloorL0, FloorL1, FloorL2Index, FloorLore } from '@/lib/floor/types';
import { AREA_STATE } from '@/lib/floor/states';
import { summarize } from '../plan/summary';
import { symbolFor, variantFor, type ArtVariant } from '../plan/symbols';

export type FindKind = 'area' | 'row' | 'lore' | 'hall';
export interface FindDoc {
  kind: FindKind;
  g: string;
  gameTitle: string;
  id: string;
  name: string;
  sub: string;
  /** A one-line type word ("Area", "Entry", "Character", "Decision"). */
  type: string;
  at: FloorAt;
  /** Where it lives ("Characters", "Codex", "The Hall"). */
  where: string;
  note?: string;
  symbol?: { key: string; v: ArtVariant };
  /** The game's own picture of a row (a game path, for the media route). */
  image?: string;
  facets?: { label: string; state: string }[];
  states: string[];
  nn: string; code: string; mid: string; tail: string; path: string; tight: string; search: string;
}

export const norm = (x: unknown) => String(x ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const gap = (s: string) => s === 'missing' || s === 'partial';

function doc(base: Omit<FindDoc, 'nn' | 'code' | 'mid' | 'tail' | 'path' | 'tight' | 'search' | 'states'> & { states?: string[]; mid?: string; tail?: string; path: string }): FindDoc {
  const nn = norm(base.name), code = norm(base.id), mid = norm(base.mid), tail = norm(base.tail), path = norm(base.path);
  const tight = nn.replace(/ /g, '');
  return { ...base, states: base.states ?? [], nn, code, mid, tail, path, tight, search: ` ${[nn, code, mid, tail, path, tight].join(' ')}` };
}

export interface GameIndexInput {
  gameId: string;
  l0: FloorL0;
  l1?: readonly FloorL1[];
  l2Index?: FloorL2Index;
  lore?: FloorLore | null;
  hall?: FloorHall;
}

export function indexGame({ gameId, l0, l1 = [], l2Index = {}, lore, hall }: GameIndexInput): FindDoc[] {
  const out: FindDoc[] = [];
  const title = l0.meta.title;
  const groupOf = new Map(l0.groups.map((g) => [g.id, g.label]));
  for (const a of l0.areas) {
    const s = summarize(a, l0.images);
    const wing = groupOf.get(a.group) ?? a.group;
    out.push(doc({
      kind: 'area', g: gameId, gameTitle: title, id: a.id, name: a.label, sub: `${wing} wing \u00B7 ${AREA_STATE[a.state].word}`, type: 'Area',
      at: { layer: 'room', room: a.id }, where: a.label, note: s.state === 'partial' ? s.isNot : s.sub,
      symbol: { key: symbolFor(a), v: variantFor(a.state) }, mid: `${wing} ${AREA_STATE[a.state].word}`, tail: `${a.note ?? ''} ${a.source ?? ''}`, path: `${a.label} ${a.id} ${wing} ${title} ${gameId}`,
    }));
  }
  for (const c of l1) {
    const owner = c.facets.filter((f) => f.group !== 'step');
    const area = l0.areas.find((a) => a.id === c.node);
    const roomLabel = area?.label ?? c.title;
    for (const r of c.rows) {
      const l2 = l2Index[c.node]?.[r.id]?.[0];
      const at: FloorAt = l2 ? { layer: 'item', room: c.node, kind: l2.kind, key: l2.key } : { layer: 'room', room: c.node };
      const cats = Object.entries(r).filter(([k, v]) => !['id', 'name', 'subtitle', 'image', 'imageFrom', 'coverage', 'detail', 'order', 'syn'].includes(k) && (typeof v === 'string' || typeof v === 'number')).map(([, v]) => String(v)).join(' ');
      out.push(doc({
        kind: 'row', g: gameId, gameTitle: title, id: r.id, name: r.name, sub: r.subtitle ?? r.kind ?? '', type: r.kind ? r.kind.charAt(0).toUpperCase() + r.kind.slice(1) : 'Entry',
        at, where: roomLabel, ...(r.image ? { image: r.image } : {}), facets: owner.map((f) => ({ label: f.label, state: r.coverage[f.key] ?? 'unknown' })), states: owner.map((f) => r.coverage[f.key] ?? 'unknown'),
        mid: `${r.subtitle ?? ''} ${cats}`, tail: Object.values(r.detail ?? {}).join(' '), path: `${roomLabel} ${c.node} ${title} ${gameId}`,
      }));
    }
  }
  if (lore) {
    const node = l0.areas.find((a) => a.id === 'codex')?.id ?? 'codex';
    const at = (kind: string, key: string, l1ref?: { node: string; id: string }): FloorAt => {
      const l2 = l1ref ? l2Index[l1ref.node]?.[l1ref.id]?.[0] : undefined;
      return l2 && l1ref ? { layer: 'item', room: l1ref.node, kind: l2.kind, key: l2.key } : { layer: 'item', room: node, kind, key };
    };
    for (const c of lore.characters) out.push(doc({ kind: 'lore', g: gameId, gameTitle: title, id: c.id, name: c.name, sub: c.kind, type: 'Character', at: at('cast', c.id, c.l1), where: 'Codex / lore', path: `codex lore ${title} ${gameId}`, mid: c.kind }));
    for (const p of lore.places) out.push(doc({ kind: 'lore', g: gameId, gameTitle: title, id: p.id, name: p.name, sub: 'Place', type: 'Place', at: at('place', p.id, p.l1), where: 'Codex / lore', path: `codex lore ${title} ${gameId}` }));
    for (const f of lore.factions) out.push(doc({ kind: 'lore', g: gameId, gameTitle: title, id: f.id, name: f.name, sub: 'Faction', type: 'Faction', at: at('faction', f.id), where: 'Codex / lore', path: `codex lore ${title} ${gameId}` }));
    for (const t of lore.threads) out.push(doc({ kind: 'lore', g: gameId, gameTitle: title, id: t.id, name: t.label, sub: 'Story thread', type: 'Thread', at: at('thread', t.id), where: 'Codex / lore', tail: t.note, path: `codex lore ${title} ${gameId}` }));
  }
  if (hall) {
    const h = (kind: 'decision' | 'exploration' | 'voice' | 'operation', id: string): FloorAt => ({ layer: 'hall', item: { kind, id } });
    for (const d of hall.decisions) out.push(doc({ kind: 'hall', g: gameId, gameTitle: title, id: d.id, name: d.label, sub: `${d.areaLabel} \u00B7 ${d.stateLabel}`, type: 'Decision', at: h('decision', d.id), where: 'The Hall', note: d.question, mid: d.areaLabel, tail: `${d.question} ${d.proposal ?? ''} ${d.answer ?? ''}`, path: `hall decision ${title} ${gameId}` }));
    for (const e of hall.explorations) out.push(doc({ kind: 'hall', g: gameId, gameTitle: title, id: e.id, name: e.question, sub: `Art & motion \u00B7 ${e.studioStatus}`, type: 'Round', at: h('exploration', e.id), where: 'The Hall', path: `hall art motion ${title} ${gameId}` }));
    for (const v of hall.voice) out.push(doc({ kind: 'hall', g: gameId, gameTitle: title, id: v.id, name: v.name, sub: `Casting \u00B7 ${v.state}`, type: 'Casting', at: h('voice', v.id), where: 'The Hall', note: v.question, mid: v.role, path: `hall casting voice ${title} ${gameId}` }));
    for (const o of hall.operations) out.push(doc({ kind: 'hall', g: gameId, gameTitle: title, id: o.id, name: o.title, sub: `Operations \u00B7 ${o.kind}`, type: 'Operation', at: h('operation', o.id), where: 'The Hall', note: o.detail, tail: o.detail, path: `hall operation ${o.kind} ${title} ${gameId}` }));
  }
  return out;
}

type Test = (d: FindDoc) => number;

/** One query -> a scorer (-1 = no match), the prototype's ranking. */
export function compile(q: string): Test {
  const predicates: ((d: FindDoc) => boolean)[] = [];
  const tokens: string[] = [];
  for (const raw of q.toLowerCase().match(/(?:[^\s"\u201C\u201D]+|"[^"]*"|\u201C[^\u201D]*\u201D)+/g) ?? []) {
    const term = raw.replace(/["\u201C\u201D]/g, ''), m = term.match(/^([a-z]+):(.+)$/);
    if (m) {
      const k = m[1], v = norm(m[2]);
      if (['missing', 'partial', 'done', 'unknown', 'incomplete'].includes(k)) {
        predicates.push((d) => d.kind === 'row' && (d.facets ?? []).some((f) => (['any', 'all', ''].includes(v) || norm(f.label).includes(v)) && (k === 'incomplete' ? gap(f.state) : f.state === k)));
        continue;
      }
      if (k === 'game') { predicates.push((d) => norm(d.g) === v || norm(d.gameTitle).includes(v)); continue; }
      if (k === 'room') { predicates.push((d) => norm(d.where) === v || (d.at.layer !== 'plan' && d.at.layer !== 'hall' && norm(d.at.room) === v)); continue; }
    }
    if (term === 'incomplete') { predicates.push((d) => d.states.some(gap)); continue; }
    if (['missing', 'partial', 'done', 'unknown'].includes(term)) { predicates.push((d) => d.states.includes(term)); continue; }
    tokens.push(...norm(term).split(' ').filter(Boolean));
  }
  const phrase = tokens.join(' ');
  return (d) => {
    for (const t of predicates) if (!t(d)) return -1;
    let score = 0;
    for (const w of tokens) {
      if (!d.search.includes(w)) return -1;
      score += d.nn === w || d.tight === w ? 100 : d.nn.startsWith(w) ? 68 : d.nn.includes(` ${w}`) ? 48 : d.nn.includes(w) ? 36 : d.code.startsWith(w) ? 25 : d.mid.includes(w) ? 20 : d.tail.includes(w) ? 11 : 4;
    }
    if (phrase) score += d.nn === phrase ? 130 : d.code === phrase ? 122 : d.nn.startsWith(phrase) ? 42 : d.nn.includes(phrase) ? 22 : 0;
    return score;
  };
}

export type FindScope = '' | 'area' | 'row' | 'info';
const inKind = (d: FindDoc, kind: FindScope) => !kind || (kind === 'info' ? d.kind === 'hall' : kind === 'row' ? d.kind === 'row' || d.kind === 'lore' : d.kind === kind);

/** Ranked hits: the open game first, then areas, then rows. */
export function search(docs: readonly FindDoc[], q: string, opts: { gameId: string; room?: string; game?: string; kind?: FindScope }): FindDoc[] {
  const test = compile(q.trim());
  const hits: [FindDoc, number][] = [];
  for (const d of docs) {
    if ((opts.game && d.g !== opts.game) || !inKind(d, opts.kind ?? '')) continue;
    const n = test(d);
    if (n < 0) continue;
    const here = d.g === opts.gameId;
    hits.push([d, n + (here ? 6 : 0) + (here && opts.room && d.where === opts.room ? 2 : 0) + (d.kind === 'area' ? 9 : d.kind === 'row' ? 3 : 0)]);
  }
  return hits.sort((a, b) => b[1] - a[1]).map(([d]) => d);
}

/** The words of a long field around the query, so a hit shows why it matched. */
export function excerpt(d: FindDoc, q: string, text: string | undefined): string {
  if (!text) return '';
  const words = norm(q).split(' ').filter((x) => x.length > 2 && !d.nn.includes(x));
  if (!words.length) return '';
  const lower = text.toLowerCase(), found = words.map((w) => lower.indexOf(w)).filter((i) => i >= 0);
  if (!found.length) return '';
  const start = Math.max(0, Math.min(...found) - 22);
  return `${start ? '\u2026' : ''}${text.slice(start, start + 99)}${text.length > start + 99 ? '\u2026' : ''}`;
}
