/**
 * Pure: a status record's note as a reader's sentence. A note is written by an agent for agents: citations of files,
 * decision numbers, work orders and code names stand between the facts. The facts stay; the raw note stays in the
 * record and is read under Sources. A part whose first clause is a code name says nothing without it and goes whole.
 */
import type { QuestPackage } from '@/lib/games/gtai-quest/types';
import { isInternalWording } from '../internalWords';

const FILE = /(?:[\w-]+\/)*[\w-]+\.(?:json|gd|md|ts|tscn|png|jpg|webp)\b/g;
/** Work orders, tile sets, versions and view angles and folders: "n18", "d5/roofs", "v32", "p70", "PHASE2", "fx/acid/art". */
const CODE = /(?<![\w-])(?:\w+\/\w+\/\w+|[dn]\d+(?:\/\w+)?|v\d{2,}|p\d{2}|PHASE\d)(?![\w-])/;
const inside = (t: string): boolean => isInternalWording(t) || CODE.test(t);

/** Class names out of a sentence, parted into their words: "ProloguePistol pickup" -> "Prologue pistol pickup". */
const HUMP = /\b[A-Z][a-z]{3,}(?:[A-Z][a-z]{2,})+\b/g;
const parted = (t: string): string => t.replace(HUMP, (w) => { const [first, ...rest] = w.split(/(?=[A-Z])/); return [first, ...rest.map((x) => x.toLowerCase())].join(' '); });

function part(raw: string, ids: readonly string[]): string | undefined {
  if (/^\s*(?:decisions\b.*|none)\s*$/i.test(raw)) return undefined;
  let t = raw.replace(/^look\.\w+ pick: ?/, 'Chosen look: ');
  for (const id of ids) t = t.replace(new RegExp(`(^|[^\\w-])${id}(?![\\w-])`, 'g'), '$1');
  t = t.replace(/ ?\(([^()]*)\)/g, (b, x: string) => (inside(x) || /^(?:decisions\b|status \w|(?:story|look)\.\w)/.test(x) ? '' : b))
    .replace(/(?: in)? ?\b(?:story|look)\.\w+/g, '').replace(/ in project\/\w*/g, '');
  const bare = t.replace(FILE, '');
  const cited = bare !== t;
  // "wave dale_patrol: 6 patrol cops": the name in front is the address of the fact behind it.
  const head = /^([^:]*): (.+)$/.exec(bare);
  const body = parted((head && inside(head[1]) ? head[2] : bare).trim().replace(/^:\s*/, '').replace(/^d\d+ /, ''));
  const clauses = body.split(/,\s+/);
  if (inside(clauses[0])) return undefined;
  const said = clauses.filter((c) => c.trim() && !inside(c)).join(', ').replace(/\bTEMP\b/g, 'temporary').replace(/\s+/g, ' ').replace(/ ([,.)])/g, '$1').replace(/^[\s,.:]+|(?:[\s,:]| in)+$/g, '');
  const whole = /^all (\d+) beats reached$/i.exec(said);
  // A note under one beat that speaks of the whole quest says so; "x.png exists" says nothing without the file name.
  if (whole) return `the test of the whole quest reached all ${whole[1]} beats`;
  return /[a-z]{2}/i.test(said) && !(cited && /^\w+$/.test(said)) ? said : undefined;
}

/** Nothing when the note was only a citation. `docs`: the quests whose beat ids a note may cite. */
export function noteWords(note: string | undefined, docs: readonly QuestPackage[] = []): string | undefined {
  const ids = docs.flatMap((q) => q.beats.map((b) => b.id));
  const out = (note ?? '').split(';').flatMap((raw) => part(raw.trim(), ids) ?? []).join('; ');
  return out ? out.charAt(0).toUpperCase() + out.slice(1) : undefined;
}
