/**
 * The sets of the Graphics page, read from the game-level record: the game now, one frame through several looks,
 * and the explored ideas (directions, variants, studies), each with a name and captions in words. Pure.
 */
import type { FloorL2Item, JsonValue, MediaItem } from '@/lib/floor/types';
import { MediaItemSchema } from '@/lib/floor/model/shared';
import { cap, isGif } from './media';
import { plain } from './parts';

export type Graphics = Extract<FloorL2Item, { kind: 'graphics' }>;
type R = Record<string, JsonValue>;
export interface Shot { m: MediaItem; caption: string }
export interface Idea { id: string; name: string; shots: Shot[]; verdict?: string; score?: string; ladder?: string }
/** `bench`: the same frame through each look, to lay one over another. */
export interface GraphicsSet { name: string; note?: string; kind: 'wall' | 'bench' | 'ideas'; ideas: Idea[]; count: number }

export const rec = (v: JsonValue | undefined): R => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v: JsonValue | undefined): R[] => (Array.isArray(v) ? v.map(rec) : []);
export const text = (v: JsonValue | undefined): string | undefined => (typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : undefined);
/** An entry's media item: its own media fields (an old record adds a `category` beside them). */
const media = (v: R): MediaItem[] => {
  const p = MediaItemSchema.safeParse(Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'category')));
  return p.success ? [p.data] : [];
};

/** A capture's label without work-order codes, zoom figures and camera names. */
export const captionOf = (label: string): string =>
  cap(plain(label).replace(/ ?\((?:n\d+|w\d+)[^)]*\)/gi, '').replace(/ ?\(concept\)/gi, '').replace(/ at \d+ px\/m/g, '').replace(/, combo view/g, '').replace(/\bCodex /g, 'generated ').replace(/^README /, '').replace(/^poster: /i, ''));

/** A picture made to present the game, by its own label or file name. */
const isPoster = (m: MediaItem) => /\bposter\b/i.test(m.label) || /(?:^|\/)poster[-_]/i.test(m.from);
const isMenu = (m: MediaItem) => !isPoster(m) && (/\b(?:title screen|main menu|pause|results|options)\b/i.test(m.label) || /front-?end/i.test(m.from));

/** "D1 Riso Refined: Codex gameplay mock (concept)" and "D1 at game size": one name, and what each picture shows. */
function idea(x: R): Idea {
  const id = text(x.id) ?? '';
  const pics = (Array.isArray(x.media) ? list(x.media) : [x]).flatMap(media);
  const first = pics[0]?.label ?? id;
  const look = /"([^"]+)" print shader/.exec(first)?.[1];
  const said = (text(x.name) ?? first).replace(/^D\d+ (?=\S)/, '').replace(/^Variant \d+: /, '');
  const raw = look ?? (text(x.name) ? said : said.includes(':') ? said.slice(0, said.indexOf(':')) : id || said);
  const name = cap(raw === raw.toUpperCase() ? raw.toLowerCase() : raw);
  const short = (l: string) => captionOf(l.replace(/^D\d+ /, '').replace(/^Variant \d+: /, '').replace(new RegExp(`^${raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:? ?`, 'i'), ''));
  return { id, name, shots: pics.map((m) => ({ m, caption: look ? name : short(m.label) || name })), verdict: text(x.verdict), score: text(x.score), ladder: text(x.ladder) };
}

const sameFrame = (ideas: readonly Idea[]) => {
  const ms = ideas.flatMap((i) => i.shots.map((x) => x.m));
  return ideas.length > 1 && ms.length === ideas.length && ms.every((m) => !isGif(m) && !!m.w && !!m.h && m.w * (ms[0].h ?? 0) === (ms[0].w ?? 0) * m.h);
};

export function setsOf(item: Graphics): GraphicsSet[] {
  const c = rec(item.current), a = rec(item.alternatives), b = rec(item.settings);
  const out: GraphicsSet[] = [];
  const add = (name: string, entries: R[], note?: string) => {
    const ideas = entries.map(idea).filter((i) => i.shots.length);
    if (ideas.length) out.push({ name, note, kind: sameFrame(ideas) && /shader/.test(ideas[0].shots[0].m.label) ? 'bench' : 'ideas', ideas, count: ideas.length });
  };
  const all = list(c.items).flatMap(media).map((m) => ({ m, caption: captionOf(m.label) }));
  const wall = (name: string, shots: Shot[], note?: string) => { if (shots.length) out.push({ name, note, kind: 'wall', ideas: [{ id: name, name, shots }], count: shots.length }); };
  wall('The game now', all.filter((x) => !isPoster(x.m) && !isMenu(x.m)));
  wall('Menus', all.filter((x) => isMenu(x.m)));
  add('Print looks', [...list(rec(b.engineComparison).items), ...list(b.items)], 'The same scene of the running game through each print look. Drag across the picture.');
  const alt = list(a.items), is = (re: RegExp) => alt.filter((x) => re.test(text(x.id) ?? ''));
  const concept = 'Concept art made to choose a look. None of it is the game.';
  add('Directions', [...list(a.directionsV2), ...is(/^D\d/)], concept);
  add('Variants', [...list(a.variants), ...is(/^variant/i)], concept);
  add('Other studies', alt.filter((x) => !/^(D\d|variant)/i.test(text(x.id) ?? '')));
  wall('Posters', all.filter((x) => isPoster(x.m)), 'Made to present the game. They are not frames of play.');
  return out;
}
