/**
 * What is wrong in one room and what waits for the owner there, worst first: data that can not be read, failing checks
 * by name, files in neither folder, open problems by title, then what waits for the owner's answer. Pure. It invents no
 * rule of its own: loss, failing checks and problems are the plan's (`plan/broken`, `plan/blockers`), so the room names
 * what its tile names; a decision or a thought waits exactly when the Hall says so (`hall/docket`).
 */
import type { FloorHall, FloorL0, FloorL1 } from '@/lib/floor/types';
import type { FloorAt } from '@/lib/floor/url';
import { buildDocket } from '../../hall/docket';
import { placeBlockers } from '../../plan/blockers';
import { failingChecks } from '../../plan/broken';
import type { RoomSummary } from '../../plan/summary';

export interface TroubleLink { label: string; at: FloorAt }
export interface Trouble {
  key: string;
  kind: 'unread' | 'fails' | 'lost' | 'problem' | 'waits';
  text: string;
  /** Where it is seen or answered; none = it has no place of its own. */
  links: TroubleLink[];
}

export interface Troubles {
  items: Trouble[];
  /** Sentences the band says, so nothing under it says them again. */
  said: string[];
  /** The names of each decision's open failed checks, by decision key: its card says them. */
  failing: Map<string, string[]>;
}

export const NO_TROUBLES: Troubles = { items: [], said: [], failing: new Map() };

/** One sentence each: what a tile and a room join with a space. */
export const sentences = (words: string): string[] => words.split(/(?<=\.)\s+/).map((x) => x.trim()).filter(Boolean);

export interface TroubleInput {
  gameId: string;
  room: string;
  l0: FloorL0 | null;
  sum: RoomSummary | null;
  sums: readonly RoomSummary[];
  /** `null` = it could not be read. */
  hall: FloorHall | null;
  /** The room's collections: its own, and a merged guest's. */
  collections: readonly (FloorL1 | null)[];
  /** The record page of a row, when it has one. */
  linkOf?: (node: string, id: string) => { kind: string; key: string } | null;
}

export function roomTroubles({ gameId, room, l0, sum, sums, hall, collections, linkOf }: TroubleInput): Troubles {
  if (!l0 || !sum) return NO_TROUBLES;
  const items: Trouble[] = [];
  const said: string[] = [];
  const held = collections.filter((c): c is FloorL1 => c !== null);

  const damage = sum.area.damage;
  if (damage) {
    said.push(...sentences(damage));
    const links = held.flatMap((c) => c.rows.filter((r) => r.unreadable === true).flatMap((r): TroubleLink[] => {
      const to = linkOf?.(c.node, r.id);
      return to ? [{ label: `Open ${r.name}`, at: { layer: 'item', room, ...to } }] : [];
    }));
    items.push({ key: 'unread', kind: 'unread', text: damage, links: links.slice(0, 3) });
  }

  const docket = hall ? buildDocket(hall, l0) : null;
  const cards = held.flatMap((c) => c.cards ?? []).filter((c) => c.key);
  const ids = new Map(cards.map((c) => [`${gameId}:${c.key}`, c.key as string]));
  const failing = new Map<string, string[]>();
  const named = new Set<string>();
  const hallItem = (id: string): FloorAt => ({ layer: 'hall', item: { kind: 'operation', id } });
  // Failed checks the Hall still lists for this room's decisions, then the catalog reviews that name the room itself.
  for (const e of docket?.ops ?? []) {
    const op = e.op;
    if (!op || op.kind !== 'failing-gate' || !op.open) continue;
    const key = e.linkedId ? ids.get(e.linkedId) : undefined;
    if (!key && !e.rooms.includes(room)) continue;
    const name = op.title;
    if (key) failing.set(key, [...(failing.get(key) ?? []), name]);
    named.add(name.toLowerCase());
    items.push({ key: op.id, kind: 'fails', text: `Check fails: ${name}`, links: [{ label: 'Open in the Hall', at: hallItem(op.id) }] });
  }
  const tile = failingChecks(sum);
  for (const name of tile.names) {
    if (!named.has(name.toLowerCase())) items.push({ key: `check:${name}`, kind: 'fails', text: `Check fails: ${name}`, links: [] });
  }
  const unnamed = tile.count - Math.max(tile.names.length, named.size);
  if (unnamed > 0) items.push({ key: 'more-checks', kind: 'fails', text: `${unnamed} more ${unnamed === 1 ? 'check fails' : 'checks fail'}`, links: [{ label: 'Open the Hall', at: { layer: 'hall' } }] });

  for (const m of sum.area.metrics) {
    if (m.kind !== 'alert' || typeof m.value !== 'number' || m.value <= 0) continue;
    items.push({ key: `alert:${m.label}`, kind: 'lost', text: `${m.value} ${m.value === 1 ? (m.unit ?? '').replace(/s$/, '') : m.unit ?? ''} ${m.label}`.replace(/\s+/g, ' '), links: [] });
  }

  for (const p of placeBlockers(l0, sums).byRoom.get(room) ?? []) {
    said.push(p.title);
    const next = p.asks ? `Waits for you: ${p.name}` : p.who;
    items.push({ key: p.id, kind: 'problem', text: `${/[.?!]$/.test(p.title) ? p.title : `${p.title}.`} ${next}`, links: [{ label: 'Open in the Hall', at: hallItem(p.id) }] });
  }

  // The order of the Hall's own queue, so the first one here is the first one there.
  const waiting = (docket?.entries ?? [])
    .filter((e) => e.waiting && (e.kind === 'decision' ? ids.has(e.id) : e.op?.kind === 'thought-recipe' && e.rooms.includes(room)))
    .sort((a, b) => a.rank - b.rank);
  for (const e of waiting) {
    items.push({
      key: e.id, kind: 'waits', text: `\u201C${e.name}\u201D waits for your answer`,
      links: [{ label: e.kind === 'decision' ? 'Decide' : 'Open in the Hall', at: { layer: 'hall', item: { kind: e.urlKind, id: e.id } } }],
    });
  }
  if (!hall && cards.length) items.push({ key: 'no-hall', kind: 'waits', text: 'What waits for your answer here could not be read.', links: [] });
  return { items, said, failing };
}

/**
 * The collection as the body under the band draws it: without the sentences and the problems the band already says. The
 * Sources sheet keeps the whole of it.
 */
export function unsaid(c: FloorL1, said: readonly string[]): FloorL1 {
  if (!said.length) return c;
  const heard = new Set(said);
  const rest = (words: string | undefined) => (words ? sentences(words).filter((x) => !heard.has(x)).join(' ') || undefined : undefined);
  const lists = c.lists?.filter((l) => l.title !== 'Can not be read').map((l) => ({ ...l, items: l.items.filter((x) => !heard.has(x)) })).filter((l) => l.items.length);
  return { ...c, note: rest(c.note), derivedNote: rest(c.derivedNote), ...(c.lists ? { lists } : {}) };
}
