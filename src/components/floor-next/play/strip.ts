/**
 * The playthrough's columns. A game with acts is laid out in the order it is played, one slice per beat. A game with no
 * acts is laid out in the order a thing is made, one slice per production step. Nothing is estimated: a column with no
 * data for a line leaves it empty.
 */
import type { Game } from '../useGame';
import { cellsOf, nameOf, type Cell, type Lamp } from '../reading';

export interface Name { name: string; lamp?: Lamp; href?: string }
export interface Line { label: string; href?: string; cells: Name[][] }
export interface Column { id: string; label: string; done: number; of: number; slices: Cell[]; pics: { path: string; name: string }[] }
export interface Strip { kind: 'acts' | 'steps'; title: string; columns: Column[]; lines: Line[]; borrowed?: string; used: ReadonlySet<string> }

const LAMP = { done: 'done', partial: 'part', todo: 'todo' } as const;

const ART = /art|icon|mesh|material|rig|vfx|animation|audio|\bvo\b|music|sfx|terrain|shader|texture|glyph|portrait|model|montage|clip|retarget|skeleton|mixamo|loop|layer|sound|mix|3d/i;
const STAGES: readonly { id: string; label: string; is: (s: string) => boolean }[] = [
  { id: 'concept', label: 'Concept', is: (s) => /^concept (brief|&)/i.test(s) },
  { id: 'engine', label: 'Into the engine', is: (s) => /packag|build|wiring|integration/i.test(s) },
  { id: 'check', label: 'Checked', is: (s) => /gate|balance|telemetry|sim\b|cert|test/i.test(s) },
  { id: 'everyone', label: 'For every player', is: (s) => /locali[sz]|accessib/i.test(s) },
  { id: 'art', label: 'Look and sound', is: (s) => ART.test(s) },
  { id: 'rules', label: 'Rules and numbers', is: () => true },
];
const ORDER = ['concept', 'rules', 'art', 'everyone', 'check', 'engine'];

export function stripOf(g: Game): Strip {
  const acts = g.l0.areas.find((a) => a.perAct?.length);
  return acts?.perAct ? byAct(g, acts.id, acts.perAct) : byStep(g);
}

function byAct(g: Game, actsRoom: string, perAct: NonNullable<Game['l0']['areas'][number]['perAct']>): Strip {
  const items = g.l0.areas.flatMap((a) => (a.items ?? []).filter((i) => i.act).map((i) => ({ ...i, room: a.id })));
  const places = new Set(g.l0.areas.filter((a) => a.items?.length && (a.id === 'districts' || a.id === 'arena')).map((a) => a.id));
  const bosses = new Set(g.l0.areas.filter((a) => a.id === 'boss-arenas').map((a) => a.id));
  const cast = g.l0.areas.find((a) => a.roster?.length);
  const first = new Map<string, string[]>();
  for (const r of cast?.roster ?? []) { const at = perAct.find((p) => r.acts.includes(p.id)); if (at) first.set(at.id, [...(first.get(at.id) ?? []), r.name]); }
  const columns = perAct.map((p): Column => {
    const done = p.byState.done ?? 0, part = p.byState.partial ?? 0, todo = Math.max(0, p.beats - done - part);
    const of = (lamp: Lamp, c: number): Cell[] => Array.from({ length: c }, () => ({ lamp }));
    const pics = items.filter((i) => i.act === p.id && (places.has(i.room) || bosses.has(i.room))).flatMap((i) => { const path = g.served(i.image); return path ? [{ path, name: i.name }] : []; });
    return { id: p.id, label: p.label.replace(/:.*/, ''), done, of: p.beats, slices: [...of('done', done), ...of('part', part), ...of('todo', todo)], pics };
  });
  const pick = (rooms: ReadonlySet<string>) => perAct.map((p) => items.filter((i) => i.act === p.id && rooms.has(i.room)).map((i): Name => ({ name: i.name.replace(/\s*\(.*?\)/g, ''), lamp: LAMP[i.state] })));
  const line = (label: string, rooms: ReadonlySet<string>): Line[] => { const cells = pick(rooms), room = [...rooms][0]; return cells.some((c) => c.length) ? [{ label, href: room ? g.roomHref(room) : undefined, cells }] : []; };
  const lines = [...line('Places', places), ...line('Boss fights', bosses), ...(cast ? [{ label: 'First met', href: g.roomHref(cast.id), cells: perAct.map((p) => (first.get(p.id) ?? []).map((name): Name => ({ name }))) }] : [])];
  // No picture of any act: the owner's own pick in the Studio stands behind it, said to be a concept.
  let borrowed: string | undefined;
  if (columns.every((c) => !c.pics.length)) {
    const pick = g.docket?.visuals.find((e) => /camera|art$/.test(e.decision?.dimension ?? '') && e.pic) ?? g.docket?.visuals.find((e) => e.pic);
    if (pick?.pic) { columns[0].pics.push({ path: pick.pic, name: pick.name }); borrowed = pick.name; }
  }
  const total = columns.reduce((c, x) => c + x.of, 0), done = columns.reduce((c, x) => c + x.done, 0);
  const dark = columns.find((c) => c.done === 0);
  const title = done === 0 ? `None of the ${total} beats is finished yet.` : `${done} of ${total} beats are finished.${dark ? ` The lights go out at ${dark.label}.` : ''}`;
  return { kind: 'acts', title, columns, lines, borrowed, used: new Set([actsRoom, ...places, ...bosses, ...(cast ? [cast.id] : [])]) };
}

function byStep(g: Game): Strip {
  const rooms = g.model.sums.filter((s) => s.steps?.length);
  const by = new Map<string, { cell: Cell; room: string }[]>(ORDER.map((o) => [o, []]));
  for (const s of rooms) for (const cell of cellsOf(g, s)) by.get(STAGES.find((x) => x.is(cell.name ?? ''))!.id)!.push({ cell: { ...cell, name: `${nameOf(s)}: ${cell.name}` }, room: nameOf(s) });
  const rank: Record<Lamp, number> = { done: 0, part: 1, bad: 2, miss: 2, todo: 3, unknown: 4 };
  const ids = ORDER.filter((o) => by.get(o)!.length);
  const columns = ids.map((id): Column => {
    const all = by.get(id)!;
    return { id, label: STAGES.find((s) => s.id === id)!.label, done: all.filter((x) => x.cell.lamp === 'done').length, of: all.length, slices: all.map((x) => x.cell).sort((a, b) => rank[a.lamp] - rank[b.lamp]), pics: [] };
  });
  const names = (id: string, lamp: Lamp) => [...new Set(by.get(id)!.filter((x) => x.cell.lamp === lamp).map((x) => x.room))].map((name): Name => ({ name, lamp }));
  const lines: Line[] = [{ label: 'Proven', cells: ids.map((id) => names(id, 'done')) }, { label: 'Did not pass', cells: ids.map((id) => names(id, 'bad')) }];
  const total = columns.reduce((c, x) => c + x.of, 0), done = columns.reduce((c, x) => c + x.done, 0);
  return { kind: 'steps', title: `${done} of ${total} production steps are proven.`, columns, lines, used: new Set() };
}
