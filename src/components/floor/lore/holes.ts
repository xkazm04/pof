/**
 * A hole's title in plain words (pure). The agent that read the game titles each hole; most titles read well and stay
 * as written. One that leans on production words ("voice bible", "moveset", a folder) is said again from what the
 * hole's own kind and links state: which events, which people, which cells. No fact is added, and the title as
 * recorded stays under Sources.
 */
import type { LoreGap } from '@pof-std/contracts';
import { isInternalWording, readable } from '@/lib/floor/read/internalWords';
import type { Board, Row, Sec } from './model';
import { actLabel, facetLong, plural } from './words';
import { citeIndex, citeOf } from './cite';

/** Words of the production, not of the story: a first-time reader cannot know what they name. */
const INSIDER = /voice bible|moveset|outline rows?|\btemplates?\b|leaked|regist(?:er|ry|ers|ries)\b|\bintake\b|descoped|host proposal|cast reset|week plan|owner-only|\b[\w-]+\/(?=\s|\)|$)/i;
export const isInsider = (t: string, ids?: ReadonlySet<string>): boolean => INSIDER.test(t) || isInternalWording(t, ids);

const list = (xs: readonly string[]): string => (xs.length < 2 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const ONE: Readonly<Record<Sec, string>> = { cast: 'character', places: 'place', threads: 'thread', factions: 'faction' };
const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const short = (r: Row) => r.name.replace(/\s*\(.*\)\s*$/, '');

/** "Dent, Tonnage and Kerf", or how many there are when the names would not fit a title. */
function whom(rows: readonly Row[]): string {
  if (rows.length <= 4) return list(rows.map(short));
  const secs = (['cast', 'places', 'threads', 'factions'] as const).map((sec) => rows.filter((r) => r.sec === sec).length ? plural(rows.filter((r) => r.sec === sec).length, ONE[sec]) : '').filter(Boolean);
  return list(secs);
}
/** The cells every one of these rows has in one of these states, in the board's order, by name. */
function shared(rows: readonly Row[], states: readonly string[]): string {
  const keys = (rows[0]?.keys ?? []).filter((k) => rows.every((r) => r.f[k]?.state && states.includes(r.f[k].state ?? '')));
  return keys.length && keys.length <= 4 ? list(keys.map((k) => facetLong(k).toLowerCase())) : '';
}
function acts(b: Board, evs: readonly number[]): string {
  return list([...new Set(evs.map((i) => actLabel(b.ev[i].act)[1]))].map((x) => (x === 'Finale' ? 'the finale' : x)));
}

function fromData(b: Board, g: LoreGap): string {
  const at = b.holeRows.get(g.id) ?? { rows: [], evs: [] };
  const all = at.rows.map((n) => b.rows[n]), people = all.filter((r) => r.sec !== 'threads'), thread = all.find((r) => r.sec === 'threads');
  const who = whom(people), are = people.length === 1 ? 'is' : 'are';
  const about = thread ? `\u201C${thread.name.replace(/"/g, '')}\u201D` : who;
  switch (g.kind) {
    case 'unwritten': {
      const open = at.evs.filter((i) => b.ev[i].state !== 'written');
      if (open.length > 1) return `${open.length} events in ${acts(b, open)} have no scene written yet`;
      if (open.length) return `${upper(b.ev[open[0]].label.split(':')[0])} has no scene written yet`;
      const what = shared(people, ['partial', 'missing', 'unknown']);
      return who ? (what ? `The ${what} of ${who} ${what.includes(' and ') ? 'are' : 'is'} not fully written` : `${who} ${are} not fully written`) : '';
    }
    case 'unmeasured': {
      const what = shared(people, ['unknown']);
      if (what) return `No document covers the ${what} of ${who}`;
      const part = shared(people, ['partial', 'missing', 'unknown']);
      return who ? (part ? `No document fully covers the ${part} of ${who}` : `No document fully covers ${who}`) : '';
    }
    case 'conflict': return about ? `Two documents disagree about ${about}` : '';
    case 'stale': return about ? `What a document says about ${about} is out of date` : '';
    case 'unapproved': return who ? `Drafts for ${who} wait for your approval` : '';
    case 'open-decision': return about ? `Still to decide: ${thread?.name ?? who}` : '';
    case 'measured-missing': return about ? `A document says this is missing for ${about}` : '';
    default: return '';
  }
}

/** Holes about the project's own records, which touch no row and no event. */
const RECORDS: readonly [RegExp, string][] = [
  [/\bcanon\b.*\b(?:empty|no|never)\b|\bno canon\b/i, 'No story fact has been agreed as fixed yet: the list is empty'],
];

/** What a hole of each kind is, when its own title can not be said and it is tied to no entry. */
const KIND_SAY: Readonly<Record<string, string>> = {
  unwritten: 'Something the story needs is not written yet', 'open-decision': 'A decision about the story is still open',
  unmeasured: 'No document covers part of the story', conflict: 'Two documents disagree', stale: 'A document is out of date',
  unapproved: 'Something waits for your approval', 'measured-missing': 'A document says something is missing',
};
/** What it is and where it is said, so two such holes do not read the same. */
function fromKind(b: Board, g: LoreGap): string {
  const say = KIND_SAY[g.kind] ?? 'Something is still open';
  const from = g.evidence[0]?.source;
  const where = from ? citeOf(citeIndex(b.lore), from).words : '';
  return where && !isInsider(where, b.ids) ? `${say} (${where})` : say;
}

/** The hole's title for the page. */
export function holeTitle(b: Board, g: LoreGap): string {
  if (!isInsider(g.title, b.ids)) return g.title;
  const known = RECORDS.find(([re]) => re.test(g.title));
  const plain = readable(g.title, b.ids);
  return fromData(b, g) || known?.[1] || (plain && !isInsider(plain, b.ids) ? plain : fromKind(b, g));
}
