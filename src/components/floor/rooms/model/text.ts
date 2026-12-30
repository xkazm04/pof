/**
 * Small text helpers the room surfaces share (the prototype's `catalog.js` `fmt`, `cap`, `label`, `field`, `norm`,
 * `shortFacet`; Q0 duplicates D01, D02, D39-D41 collapse here). Pure, no React.
 */
import type { Facet } from '@/lib/floor/types';
import { withUnit } from '@/lib/floor/unitKey';

const NUMBER = new Intl.NumberFormat('en-US');
/** A count as the owner reads it: `6,476`. */
export const fmt = (n: number): string => NUMBER.format(n);

export const cap = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** A sentence start: a plain word is capitalised, an identifier or a path (`crowd_panic x2`, `src/a.ts`) stays as written. */
export const sentence = (s: string): string => (/^[a-z]+(?=[\s,.;:!?)]|$)/.test(s) ? cap(s) : s);

/** Two digits, the row and act numbering (`01`). */
export const pad2 = (n: number): string => String(n).padStart(2, '0');

/** One word or the plural, by count. */
export const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

const LABEL: Readonly<Record<string, string>> = {
  ai: 'AI', inEngine: 'In engine', itemTypes: 'Item types', ueAssets: 'Engine assets', madeWith: 'Made with', home: 'Where', na: 'N/A', hp: 'HP',
  perf: 'Performance', size: 'Build size', quality: 'Quality', stack: 'Stack', voice: 'Voice cast', syn: 'Synthetic',
};

/** A data key as a heading: `inEngine` -> `In engine`, `quest-beat` -> `Quest beat`. */
export function label(k: string): string {
  return LABEL[k] ?? withUnit(String(k), (x) => cap(x.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ')));
}

/** A row field's value as words (`origin`, booleans and absent values read as words, never as blanks). */
export function fieldText(x: unknown, k: string): string {
  if (k === 'origin') return x === 'pof' ? 'Authored' : x === 'diablo1-ingest' ? 'Diablo I reference' : String(x);
  if (typeof x === 'boolean') return x ? 'Yes' : 'No';
  return x === undefined || x === null ? 'Unspecified' : String(x);
}

/** Search normal form: lower case, fold common accents and apostrophes, keep letters, numbers and script marks. */
export function norm(x: unknown): string {
  return String(x ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['\u2019]/g, '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
}

const SHORT_FACET: Readonly<Record<string, string>> = {
  design: 'Design', mesh: 'Mesh', icon: 'Icon', animations: 'Animation', ai: 'AI', lore: 'Lore', dialogue: 'Dialogue',
  speakerCast: 'Voice cast', quest: 'Quest', beats: 'Beat',
};

/** The column heading for a facet (the prototype's `shortFacet`). */
export function shortFacet(f: Facet): string {
  if (/^dialogue and voice$/i.test(f.label)) return 'Dialogue';
  if (f.key === 'art') return f.label.includes('Art /') ? 'Art / icon' : f.label === 'Icon' ? 'Icon' : 'Art';
  if (f.key === 'asset') return f.label === 'Audio produced' ? 'Audio' : f.label === 'Lines recorded' ? 'Recorded' : 'Produced';
  return SHORT_FACET[f.key] ?? f.label;
}

/** A source line without its basis prefix and route boilerplate (the prototype's `story.js` `short`). */
export function shortSource(s: string | undefined): string {
  return String(s ?? '')
    .replace(/^(derived|real|unknown): /, '')
    .replace(/^GET \/api\/games\/[\w-]+\/status /, 'status ')
    .replace(/status dimensions\["?([\w.]+)"?\]/, 'status \u00B7 $1')
    .replace(/^project\/quests\/[\w-]+\/quest\.json /, 'quest.json \u00B7 ')
    .replace(/ body$/, '');
}

/** Group a list by a key, keeping first-seen order (the prototype's `by`). */
export function groupBy<T, K>(list: readonly T[], key: (x: T) => K): [K, T[]][] {
  const m = new Map<K, T[]>();
  for (const x of list) {
    const k = key(x);
    const bucket = m.get(k);
    if (bucket) bucket.push(x);
    else m.set(k, [x]);
  }
  return [...m];
}

const COLLATOR = new Intl.Collator('en', { numeric: true });
export const byName = (a: string, b: string): number => COLLATOR.compare(a, b);
