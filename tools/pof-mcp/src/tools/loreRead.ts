/**
 * The stored story world, read back bounded: an overview (ids and open holes), one section a page at a time, or one
 * entry in the shape `changeLore` takes. Poof works out the figures, so entries carry none. What is left out is said.
 */
import { PAGE_CHARS } from './productionParts.js';

export const LORE_SECTIONS = ['characters', 'places', 'timeline', 'factions', 'threads', 'gaps', 'sources'] as const;
export type LoreSection = (typeof LORE_SECTIONS)[number];

/** The most ids of a section, and holes, the overview lists. */
export const IDS_SHOWN = 200;
export const HOLES_SHOWN = 100;

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v !== null && typeof v === 'object' && !Array.isArray(v);
const rows = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isObj) : []);
const idOf = (s: LoreSection, e: Rec) => String(s === 'sources' ? e.file : e.id);
const bare = (e: Rec) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== 'score'));

function overview(lore: Rec, head: Rec): Rec {
  const counts = isObj(lore.counts) ? lore.counts : {};
  const sections = Object.fromEntries(LORE_SECTIONS.map((s) => {
    const all = rows(lore[s]);
    const facets = isObj(counts[s]) && isObj((counts[s] as Rec).facets) ? ((counts[s] as Rec).facets as Rec).all : undefined;
    const more = all.length - IDS_SHOWN;
    return [s, {
      total: all.length, ...(facets ? { facets } : {}),
      ...(s === 'gaps' || s === 'sources' ? {} : { ids: all.slice(0, IDS_SHOWN).map((e) => idOf(s, e)), ...(more > 0 ? { more: `${more} ids not shown: read the section` } : {}) }),
    }];
  }));
  const holes = rows(lore.gaps);
  return {
    ...head, sections,
    holes: holes.slice(0, HOLES_SHOWN).map((g) => ({ id: g.id, kind: g.kind, title: g.title })),
    ...(holes.length > HOLES_SHOWN ? { holesNotShown: `${holes.length - HOLES_SHOWN}: read section "gaps"` } : {}),
    note: 'Pass section for its entries, section and id for one. Change entries with poof_status_write changeLore.',
  };
}

export function loreRead(written: unknown, gameId: string, args: { section?: LoreSection; id?: string; from?: number }): Rec {
  if (!isObj(written) || !isObj(written.lore)) {
    return { gameId, part: 'lore', note: 'No lore is written for this game yet. Write it with setLore; poof_status_guide { topic: "lore" } says how.' };
  }
  const lore = written.lore;
  const head = { gameId, part: 'lore', asOf: lore.asOf, by: written.by, writtenAt: written.at };
  const { section, id } = args;
  if (!section) {
    if (id !== undefined) throw new Error('with part "lore", "id" needs "section"');
    return overview(lore, head);
  }
  const all = rows(lore[section]);
  if (id !== undefined) {
    const one = all.find((e) => idOf(section, e) === id);
    if (!one) throw new Error(`no entry "${id}" in ${section}. Its ids: ${all.slice(0, IDS_SHOWN).map((e) => idOf(section, e)).join(', ') || 'none'}`);
    return { ...head, section, lore: { [section]: [bare(one)] }, note: `To change it: poof_status_write { op: "changeLore", lore: { asOf, ${section}: [the whole entry, edited] } }.` };
  }
  const from = Math.max(0, args.from ?? 0);
  const page: Rec[] = [];
  let size = 0;
  for (const e of all.slice(from).map(bare)) {
    size += JSON.stringify(e).length;
    if (page.length && size > PAGE_CHARS) break;
    page.push(e);
  }
  const next = from + page.length;
  const more = next < all.length;
  return {
    ...head, section, total: all.length, lore: { [section]: page },
    ...(more ? { next } : {}),
    note: more || from ? `Entries ${from + 1}-${next} of ${all.length}${more ? `; ${all.length - next} more with from: ${next}` : ''}.` : 'The whole section.',
  };
}
