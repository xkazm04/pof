/**
 * Find's query language. Plain words match anywhere; the rest narrows:
 *   "exact words"   the words together, as written
 *   in:items        one room (also `room:`)          game:rtai    one game
 *   type:quest      one kind of record
 *   missing:art     records whose art is missing     incomplete, missing, partial, done, reported, unknown  by any column
 */
import { norm } from './text';

export const STATE_WORDS = ['missing', 'partial', 'done', 'reported', 'unknown', 'incomplete'] as const;
export const FILTER_WORDS = ['in', 'room', 'game', 'type', ...STATE_WORDS] as const;
export type Filter = { by: 'in' | 'game' | 'type'; value: string } | { by: 'state'; state: string; facet: string };
export interface Query { words: string[]; phrases: string[]; filters: Filter[] }

const TERMS = /(?:[^\s"\u201C\u201D]+|"[^"]*"?|\u201C[^\u201D]*\u201D?)+/g;
const isState = (w: string): boolean => (STATE_WORDS as readonly string[]).includes(w);

export function parseQuery(q: string): Query {
  const out: Query = { words: [], phrases: [], filters: [] };
  for (const raw of q.toLowerCase().match(TERMS) ?? []) {
    const m = /^([a-z]+):(.*)$/.exec(raw);
    const value = m ? norm(m[2]) : '';
    if (m && isState(m[1])) { out.filters.push({ by: 'state', state: m[1], facet: value === 'any' || value === 'all' ? '' : value }); continue; }
    if (m && ['in', 'room', 'game', 'type'].includes(m[1])) {
      if (value) out.filters.push({ by: m[1] === 'game' ? 'game' : m[1] === 'type' ? 'type' : 'in', value });
      continue;
    }
    if (isState(raw)) { out.filters.push({ by: 'state', state: raw, facet: '' }); continue; }
    const words = norm(raw).split(' ').filter(Boolean);
    if (/["\u201C]/.test(raw) && words.length) out.phrases.push(words.join(' '));
    out.words.push(...words);
  }
  return out;
}

/** The filter being typed at the end of the query (`in:cha`), for completions; null when the last word is not one. */
export function openFilter(q: string): { word: (typeof FILTER_WORDS)[number]; value: string; head: string } | null {
  const m = /(^|\s)([a-z]+):("?)([^"\s]*)$/i.exec(q);
  const word = FILTER_WORDS.find((w) => w === m?.[2].toLowerCase());
  return m && word ? { word, value: norm(m[4]), head: q.slice(0, m.index + m[1].length) } : null;
}

/** `in:` and its value as the user would type it (quoted when it holds a space). */
export const filterText = (word: string, value: string): string => `${word}:${/\s/.test(value) ? `"${value}"` : value}`;
