// The store's filters in the page address, so a filtered shelf survives a reload and can be sent to someone. Pure.
//
// Every value is checked against what the shelf can show: an address is typed and edited by people. The 18+ audience is
// never written or read, because that choice goes through the date-of-birth check and must not travel in a link.
import type { Catalog } from '../../format';
import { AI_CHOICES, LENGTH_CHOICES, SORT_CHOICES, type Choices, type FilterKey, type Filters } from './filters';

const ids = (choices: Choices): readonly string[] => choices.map(([v]) => v);

/** The filters with a closed list of values, by address name. */
const CLOSED: Readonly<Partial<Record<FilterKey, readonly string[]>>> = {
  time: ids(LENGTH_CHOICES),
  ai: ids(AI_CHOICES),
  audience: ['everyone', 'teen', 'mature'],
  access: ['Free', 'Paid'],
  fallback: ['authored', 'required'],
  safe: ['clean'],
  work: ['original', 'fan'],
  sort: ids(SORT_CHOICES),
};
/** Filters that sit in the extra row: it opens when the address sets one, so the visitor sees why the shelf is short. */
const EXTRA: readonly FilterKey[] = ['access', 'fallback', 'safe', 'work', 'tag'];
/** Tags that were spelled another way before 28 Dec 2026: a link sent before then still finds its games. */
const RENAMED = new Map(Object.entries({
  cosy: 'cozy', 'creepy-cosy': 'creepy-cozy', colourful: 'colorful', defence: 'defense', favours: 'favors', flatshare: 'roommates', funfair: 'carnival',
  harbour: 'harbor', honour: 'honor', labour: 'labor', sledge: 'sled', theatre: 'theater',
}));
/** A search longer than this is not a search. */
const MAX_QUERY = 80;

/** The filters an address asks for; unknown names and values are ignored. `tags` are the tags open to everyone. */
export function readAddress(search: string, catalog: Catalog, tags: readonly string[]): Filters {
  const q = new URLSearchParams(search);
  const out: Partial<Record<FilterKey, string>> = {};
  for (const [key, allowed] of Object.entries(CLOSED) as [FilterKey, readonly string[]][]) {
    const v = q.get(key);
    if (v && allowed.includes(v)) out[key] = v;
  }
  const type = catalog.frameworks.find((f) => f.id === q.get('type'));
  if (type) out.type = type.id;
  // A genre brings its own framework, whatever the address says about it.
  const genre = catalog.genres.find((g) => g.id === q.get('genre'));
  if (genre) {
    out.genre = genre.id;
    out.type = genre.framework;
  }
  const asked = q.get('tag') ?? '';
  const tag = RENAMED.get(asked) ?? asked;
  if (tag && tags.includes(tag)) out.tag = tag;
  const query = q.get('query')?.trim().slice(0, MAX_QUERY);
  if (query) out.query = query;
  return { ...(out as Filters), ...(EXTRA.some((k) => out[k]) ? { open: true } : {}) };
}

/** `search` with the filters written into it. Names this page does not own are left as they are. */
export function writeAddress(search: string, f: Filters, tags: readonly string[]): string {
  const q = new URLSearchParams(search);
  const set = (key: string, v: string | undefined) => (v ? q.set(key, v) : q.delete(key));
  for (const key of Object.keys(CLOSED) as FilterKey[]) set(key, f[key] === 'adult' ? undefined : f[key]);
  set('genre', f.genre);
  set('type', f.genre ? undefined : f.type);
  set('tag', f.tag && tags.includes(f.tag) ? f.tag : undefined);
  set('query', f.query?.trim().slice(0, MAX_QUERY));
  return q.toString();
}
