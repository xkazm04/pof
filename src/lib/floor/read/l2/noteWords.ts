/**
 * The production's working notes and the comments of the game's own sound tables, in words a first-time reader can
 * follow. Both are written by the people and agents who build the game, so they name files, folders, tasks and
 * identifiers ("shot_* cues re-pitched", "weapons/art/fx 52 + colour 44"). What a name means stays, the name itself
 * is read under Sources. Pure text; nothing is added that the note does not say.
 */
import { internalWords, isInternalWording, readable } from '../internalWords';

const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const spaced = (t: string): string => t.replace(/_+/g, ' ').trim();

/** A folder of a game project: at least one slash and one of the usual project folders in it. */
const FOLDER = String.raw`(?:[\w.-]+\/)*(?:art|assets|src|public|project|steam|evidence|features|docs|tools)(?:\/[\w.-]*)+|(?:[\w.-]+\/)+(?:art|assets|audio|store)\b(?:\/[\w.-]+)*`;
const FILE = /[\w./-]+\.(?:json|tsx?|js|gd|cs|md|tscn|tres|wav|ogg|mp3)\b\s*:?/gi;

const STEPS: readonly (readonly [RegExp, string | ((...m: string[]) => string)])[] = [
  [/\s*\(--[^()]*\)/g, ''],
  [/\bbehind --[\w-]+/g, 'behind a switch'],
  [new RegExp(String.raw`\bin ${FILE.source}`, 'gi'), 'in the game\u2019s data'],
  [FILE, ''],
  // Where a decision is written: the decision keeps its subject.
  [/;?\s*\bdecisions?:\d+/gi, ''],
  [/\blook\.(\w+) asks(?: for)?\b/gi, 'the chosen $1 direction asks for'],
  [/\blook\.(\w+)(?: pick)?:/gi, 'chosen $1 direction:'],
  [/\b[a-z]+\.([a-z]+):/g, '$1:'],
  // "in src/ui" is in the project; "weapons/art/fx 52" is 52 files.
  [new RegExp(String.raw`\bin (?:${FOLDER})`, 'g'), 'in the project'],
  [new RegExp(String.raw`(?:${FOLDER})\s+(\d+)\b`, 'g'), '$1 files'],
  [new RegExp(FOLDER, 'g'), ''],
  // Files by the angle they are drawn for: "p70/car 7", "p70 / p55".
  [/\bp(\d{2})\/(\w+) (\d+)\b/g, '$3 $2 files at $1\u00b0'],
  [/\bp(\d{2})\/p(\d{2}) (\w+)\b/g, '$3 drawn at $1\u00b0 and $2\u00b0'],
  [/\bp(\d{2})\s*\/\s*p(\d{2})\b/g, 'drawn at $1\u00b0 and $2\u00b0'],
  [/\bp(\d{2})\b/g, '$1\u00b0'],
  // Documents, tasks and milestones.
  [/\bPHASE\d+\s+/g, ''],
  [/\s*\(n\d+\)/g, ''],
  [/\bM0*(\d+)\b/g, 'milestone $1'],
  [/\bvoiced TEMP\b/g, 'recorded with temporary voices'],
  [/\bTEMP\b/g, 'temporary'],
  [/\bre-pitched\b/g, 'played at another pitch'],
  [/\breuse pitched shared files\b/g, 'sounds reuse shared files at another pitch'],
  // "ui_click/confirm/back x2 each": one start, several names.
  [/\b([a-z]+)_([a-z][a-z_]*)((?:\/[a-z][a-z_]*)+)/g, (_, start, first, more) => `${start}: ${[first, ...more.split('/').filter(Boolean)].map(spaced).join(', ')}`],
  [/\b([a-z][a-z0-9_]*?)_(\d+)-(\d+)\b/g, (_, stem, from, to) => `${spaced(stem)} ${from} to ${to}`],
  [/\b([a-z][a-z0-9_]*?)_\*\s+(\d+)\b/g, (_, stem, n) => `${n} ${spaced(stem)} files`],
  [/\b([a-z][a-z0-9_]*?)_\*/g, (_, stem) => spaced(stem)],
  [/\bx\s?(\d+) each\b/g, '($1 each)'],
  [/(\w) x\s?(\d+)\b/g, '$1 ($2)'],
  [/\b[a-z0-9]+(?:_[a-z0-9]+)+\b/g, (m) => spaced(m).replace(/ 0+(\d)/g, ' $1')],
  [/\b([a-z]+)((?:[A-Z][a-z]+)+)\b/g, (m) => m.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()],
  [/\bui\b/g, 'UI'],
];

const tidy = (t: string): string => t.replace(/\(\s*[;,]?\s*\)/g, '').replace(/\s+([,;:.)])/g, '$1').replace(/[;,:](?:\s*[;,:])+/g, (m) => (m.includes(';') ? ';' : m[0])).replace(/\(\s+/g, '(').replace(/\s{2,}/g, ' ')
  .replace(/^[\s,;:.+&]+|[\s,;:+&]+$/g, '');

/** A production note in plain words; undefined when nothing but names was in it. */
export function plainNote(note: string | undefined): string | undefined {
  if (!note) return undefined;
  const t = tidy(STEPS.reduce((x, [re, to]) => (typeof to === 'string' ? x.replace(re, to) : x.replace(re, to)), note));
  return /[a-z]{2}/i.test(t) ? readable(cap(t)) : undefined;
}

/** A name with a mark no reader has a use for: code, files, options, task tags. */
const CODE = /`|--\w|\w_\w|\w\/\w+\/|\b[a-z]+[A-Z]\w*|\b(?:[A-Z][a-z]+){2,}\b|\b[A-Z]\w+\.\w|\.(?:gd|json|ts|md)\b|\bn\d+\b|\blanes?\b|\bAPI\b|[<>=]/;

/**
 * What the game's own table says about one of its sounds, short: the task tag in front, the asides that name code and
 * everything after the first full thought are left out. Undefined when no plain sentence remains.
 */
export function cueWords(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const bare = text.replace(/^(?:n\d+|[a-z]\d+[\w-]*|weekend lab)\b[^:]*:\s*/, '').replace(/,? ?\blayer \d+(?=:)/, '').replace(/^:\s*/, '')
    .replace(/\s*\(([^()]*)\)/g, (all, x: string) => (CODE.test(x) || /^the before|pitched|\d\.\d/.test(x) ? '' : all));
  const first = /^.{12,}?[.;](?=\s)/.exec(bare)?.[0].replace(/[.;]$/, '') ?? bare;
  const parts = first.replace(/\.$/, '').split(/:\s+/);
  // A long comment goes on to tune the sound: what happens comes first, how it was made after the colon.
  let said = first.length > 130 ? parts[0] : parts.join(': ');
  while (CODE.test(said) && said.includes(': ')) said = said.slice(0, said.lastIndexOf(': '));
  // An aside cut in half by the end of the sentence goes with it.
  if ((said.match(/\(/g)?.length ?? 0) > (said.match(/\)/g)?.length ?? 0)) said = said.slice(0, said.lastIndexOf('('));
  said = tidy(said.replace(/,?\s*layered with [\w ]*$/, ''));
  return !said || CODE.test(said) || isInternalWording(said) ? undefined : cap(said);
}

/** A source comment, without the sentences that name code. */
export function commentWords(text: string | undefined): string | undefined {
  const kept = text?.split(/(?<=[.;])\s+/).filter((x) => !CODE.test(x) && !isInternalWording(x)).join(' ').trim();
  return kept || undefined;
}

/** An item named by an identifier (`castNet`) as words (`Cast net`); any other name as written. */
export function displayName(name: string): string {
  if (!/^[a-z]+(?:[A-Z][a-z0-9]*)*$/.test(name)) return name;
  const w = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** An engine identifier as the thing it names: `SC_ForestBed_Night` -> `forest bed night`, `UARPGTimeOfDay` -> `time of day`. */
const thing = (id: string): string => id.replace(/^[A-Z]{1,8}_/, '').replace(/^[UAFE](?:[A-Z]{2,}(?=[A-Z][a-z])|(?=[A-Z][a-z]))/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_+/g, ' ').toLowerCase();

/** A design text: a plain two-word name is spaced ("WaveEntry"), a sentence that still names code is left out. */
export function designWords(text: string | undefined): string | undefined {
  if (!text) return undefined;
  return readable(internalWords(text).filter((w) => /^(?:[A-Z][a-z]+){2,}$/.test(w)).reduce((t, w) => t.replaceAll(w, w.replace(/([a-z])([A-Z])/g, '$1 $2')), text));
}

/** A short statement about one identified thing ("SC_Bed_Night \u2014 no source yet"): said of the thing, not of its identifier. */
export function thingWords(text: string): string {
  return cap(internalWords(text).filter((w) => /^\w+$/.test(w)).sort((a, b) => b.length - a.length).reduce((t, w) => t.replaceAll(w, thing(w)), text).replace(/ \u2014 /, ': '));
}
