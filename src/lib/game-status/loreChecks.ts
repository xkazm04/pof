/**
 * What a lore WRITE is checked for beyond its shape. Never on a read: a document stored before these checks reads as it
 * always did (so none of this is in `LoreSchema`).
 */
import type { LoreWrite } from '@pof-std/contracts';

export const LORE_SECTIONS = ['characters', 'places', 'timeline', 'factions', 'threads', 'gaps'] as const;
export type LoreSection = (typeof LORE_SECTIONS)[number];
export const LORE_NOUN: Readonly<Record<LoreSection, string>> = { characters: 'character', places: 'place', timeline: 'event', factions: 'faction', threads: 'thread', gaps: 'hole' };

/** How to get the long description of the format (`tools/pof-mcp`). */
export const LORE_HELP = 'poof_status_guide { topic: "lore" } has a small valid example.';
const SHOWN = 5;

const listed = (names: readonly string[], shown = SHOWN) => `${names.slice(0, shown).join(', ')}${names.length > shown ? ` (+${names.length - shown} more)` : ''}`;
const blank = (s: string | undefined) => !s?.trim();

/** One fault of a document: what it is, and the entry it is in as the refusal names it. */
export interface LoreFault { kind: 'unsourced' | 'unquoted' | 'twice' | 'nowhere'; section: LoreSection; id: string; say: string }
const FAULT: Readonly<Record<LoreFault['kind'], string>> = {
  unsourced: 'A topic that is done or partial needs a source (the file and line it was read from). Without one',
  unquoted: 'A written event needs a source and an excerpt (the words quoted). Without both',
  twice: 'The same id is used twice',
  nowhere: 'A hole is about an id that is in no section',
};

export function loreFaults(lore: LoreWrite): LoreFault[] {
  const faults: LoreFault[] = [];
  for (const section of ['characters', 'places', 'factions'] as const) {
    for (const e of lore[section]) for (const [facet, f] of Object.entries(e.facets)) {
      if ((f.state === 'done' || f.state === 'partial') && blank(f.source)) faults.push({ kind: 'unsourced', section, id: e.id, say: `${LORE_NOUN[section]} "${e.id}" (${facet} is ${f.state})` });
    }
  }
  for (const e of lore.timeline) {
    if (e.state === 'written' && (blank(e.source) || blank(e.excerpt))) faults.push({ kind: 'unquoted', section: 'timeline', id: e.id, say: `"${e.id}"` });
  }
  for (const section of LORE_SECTIONS) {
    const seen = new Set<string>(), again = new Set<string>();
    for (const e of lore[section]) (seen.has(e.id) ? again : seen).add(e.id);
    for (const id of again) faults.push({ kind: 'twice', section, id, say: `${LORE_NOUN[section]} "${id}"` });
  }
  const known = new Set(LORE_SECTIONS.filter((s) => s !== 'gaps').flatMap((s) => lore[s].map((e) => e.id)));
  for (const g of lore.gaps) for (const id of Object.values(g.about ?? {}).flat()) {
    if (!known.has(id!)) faults.push({ kind: 'nowhere', section: 'gaps', id: g.id, say: `hole "${g.id}" (about "${id}")` });
  }
  return faults;
}

/** Why the document is refused, or undefined. Each reason names the first entries and how many more. */
export function loreRefusal(faults: readonly LoreFault[]): string | undefined {
  const reasons = (Object.keys(FAULT) as LoreFault['kind'][]).flatMap((kind) => {
    const said = faults.filter((f) => f.kind === kind).map((f) => f.say);
    return said.length ? [`${FAULT[kind]}: ${listed(said)}`] : [];
  });
  return reasons.length ? `${reasons.join('. ')}. ${LORE_HELP}` : undefined;
}

/** References inside the document that lead nowhere. They are kept, and the writer is told. */
export function eachLoreLink(lore: LoreWrite, check: (
  section: LoreSection, id: string, field: string, to: LoreSection, refs: readonly (string | undefined)[]
) => void): void {
  for (const c of lore.characters) {
    check('characters', c.id, 'faction', 'factions', [c.faction]);
    check('characters', c.id, 'mentions.events', 'timeline', c.mentions.events);
    check('characters', c.id, 'mentions.places', 'places', c.mentions.places);
    check('characters', c.id, 'mentions.threads', 'threads', c.mentions.threads);
  }
  for (const p of lore.places) {
    check('places', p.id, 'factions', 'factions', p.factions);
    check('places', p.id, 'mentions.events', 'timeline', p.mentions.events);
    check('places', p.id, 'mentions.characters', 'characters', p.mentions.characters);
  }
  for (const e of lore.timeline) {
    check('timeline', e.id, 'characters', 'characters', e.characters);
    check('timeline', e.id, 'places', 'places', e.places);
  }
  for (const f of lore.factions) {
    check('factions', f.id, 'leader', 'characters', [f.leader]);
    check('factions', f.id, 'territory', 'places', f.territory);
    check('factions', f.id, 'members', 'characters', f.members);
  }
  for (const t of lore.threads) {
    check('threads', t.id, 'payoffEvents', 'timeline', t.payoffEvents);
    check('threads', t.id, 'characters', 'characters', t.characters);
  }
  for (const g of lore.gaps) for (const [to, refs] of Object.entries(g.about ?? {})) {
    // An id no section has was refused; this is one listed under the wrong section.
    check('gaps', g.id, `about.${to}`, to as LoreSection, refs ?? []);
  }
}

export function loreLinksNotFound(lore: LoreWrite): string[] {
  const ids = (s: LoreSection) => new Set(lore[s].map((e) => e.id));
  const have = { gaps: ids('gaps'), characters: ids('characters'), places: ids('places'), timeline: ids('timeline'), factions: ids('factions'), threads: ids('threads') };
  const lost: string[] = [];
  const check = (section: LoreSection, id: string, field: string, to: LoreSection, refs: readonly (string | undefined)[]) => {
    for (const r of refs) if (r !== undefined && !have[to].has(r)) lost.push(`${LORE_NOUN[section]} "${id}": ${field} "${r}"`);
  };
  eachLoreLink(lore, check);
  return lost;
}

/** A shape refusal in words: which entry, which field. `doc` is what was checked, for the entry's id. */
export function loreShapeRefusal(doc: unknown, issues: readonly { path: string; message: string }[]): string {
  const say = issues.map(({ path, message }) => {
    const parts = path ? path.split('.') : [];
    const [section, index, ...rest] = parts;
    const rows = (doc as Record<string, unknown> | null)?.[section];
    let where = parts.join(' > ');
    if ((LORE_SECTIONS as readonly string[]).includes(section) && index !== undefined) {
      const entry = Array.isArray(rows) ? (rows[Number(index)] as { id?: unknown } | undefined) : undefined;
      const name = typeof entry?.id === 'string' ? `"${entry.id}"` : `number ${Number(index) + 1}`;
      where = [`${LORE_NOUN[section as LoreSection]} ${name}`, ...rest].join(' > ');
    }
    const what = /received undefined/.test(message) ? 'is missing' : message;
    return where ? `${where}: ${what}` : what;
  });
  return `The lore was not saved. ${listed(say)}. ${LORE_HELP}`;
}
