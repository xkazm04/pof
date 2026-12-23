// The store's filters (prototype market.js `available`, `matched`, store.js options), as pure functions.
import type { AiMode, Audience, FrameworkId } from '@m/data/types';
import { AI_LABELS, cost, gname, isAdult, kind, titleCase, type Catalog } from '../../format';
import type { ShelfGame } from '../../types';

export type LengthBand = 'short' | 'mid' | 'long';
export type Sort = 'az' | 'quick' | 'long' | 'new';

export interface Filters {
  readonly query?: string;
  readonly type?: FrameworkId | '';
  readonly genre?: string;
  readonly audience?: Audience | '';
  readonly ai?: AiMode | '';
  readonly access?: 'Free' | 'Paid' | '';
  readonly time?: LengthBand | '';
  readonly fallback?: 'authored' | 'required' | '';
  readonly tag?: string;
  readonly safe?: 'clean' | '';
  readonly work?: 'original' | 'fan' | '';
  readonly sort?: Sort | '';
  /** The extra filters row is open. */
  readonly open?: boolean;
}

export type FilterKey = Exclude<keyof Filters, 'open'>;

/** The games a visitor may see: certified, and adult games only once the gate has been passed. */
export function available(games: readonly ShelfGame[], adult: boolean): ShelfGame[] {
  return games.filter((g) => !isAdult(g) || adult);
}

export function matched(games: readonly ShelfGame[], adult: boolean, f: Filters, c: Catalog): ShelfGame[] {
  const words = f.query?.trim().toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const results = available(games, adult).filter((g) => {
    const d = g.rating.descriptors;
    const text = `${g.title} ${g.maker} ${g.tags.join(' ')} ${g.logline} ${kind(c, g)} ${gname(c, g)}`.toLowerCase();
    return (
      words.every((w) => text.includes(w)) &&
      (!f.type || g.framework === f.type) &&
      (!f.genre || g.genre === f.genre) &&
      (!f.audience || f.audience === g.rating.audience) &&
      (!f.ai || g.ai.mode === f.ai) &&
      (!f.access || f.access === cost(g)) &&
      (!f.time || (f.time === 'short' ? g.lengthMinutes <= 15 : f.time === 'mid' ? g.lengthMinutes > 15 && g.lengthMinutes <= 45 : g.lengthMinutes > 45)) &&
      (!f.fallback || g.ai.fallback === f.fallback) &&
      (!f.tag || g.tags.includes(f.tag)) &&
      (!f.safe || (d.sexual === 'none' && d.violence === 'none' && !d.themes.length)) &&
      (!f.work || (f.work === 'fan' ? !!g.fanWork : !g.fanWork))
    );
  });
  if (f.sort === 'az') results.sort((a, b) => a.title.localeCompare(b.title));
  if (f.sort === 'quick') results.sort((a, b) => a.lengthMinutes - b.lengthMinutes);
  if (f.sort === 'long') results.sort((a, b) => b.lengthMinutes - a.lengthMinutes);
  if (f.sort === 'new') results.sort((a, b) => b.releasedOrder - a.releasedOrder);
  return results;
}

export type Choices = readonly (readonly [string, string])[];

/** Every tag of the visible games, sorted, labelled `Bullet dodge`. */
export function tagChoices(games: readonly ShelfGame[], adult: boolean): Choices {
  return [...new Set(available(games, adult).flatMap((g) => g.tags))].sort().map((t) => [t, titleCase(t)] as const);
}

/** The genres of the chosen framework (or of both). */
export function genreChoices(c: Catalog, type: Filters['type']): Choices {
  return c.genres.filter((k) => !type || k.framework === type).map((k) => [k.id, k.name] as const);
}

export const LENGTH_CHOICES: Choices = [
  ['short', 'Up to 15 min'],
  ['mid', '16 to 45 min'],
  ['long', 'Over 45 min'],
];
export const AI_CHOICES: Choices = Object.entries(AI_LABELS);
export const SORT_CHOICES: Choices = [
  ['az', 'Title A to Z'],
  ['quick', 'Shortest first'],
  ['long', 'Longest first'],
  ['new', 'Latest added'],
];

/**
 * The filters after a framework is chosen. A genre belongs to one framework, so a genre of the other one is dropped:
 * keeping it would always leave nothing on the shelf.
 */
export function withFramework(f: Filters, type: FrameworkId | '', c: Catalog): Filters {
  const genre = f.genre ? c.genres.find((k) => k.id === f.genre) : undefined;
  return { ...f, type, genre: genre && type && genre.framework !== type ? '' : f.genre };
}

/** After the 18+ gate is passed: the visitor asked for adult games on top of what was already chosen. */
export function withAdult(f: Filters): Filters {
  return { ...f, audience: 'adult' };
}

/** After the adult games are hidden again: only what named them goes (the 18+ audience, a tag no other game has). */
export function withoutAdult(f: Filters, games: readonly ShelfGame[]): Filters {
  const tagStays = !f.tag || tagChoices(games, false).some(([t]) => t === f.tag);
  return { ...f, audience: f.audience === 'adult' ? '' : f.audience, tag: tagStays ? f.tag : '' };
}

/** A tag picked in a game's window: every game with that tag, in the order the visitor chose. */
export function onlyTag(f: Filters, tag: string): Filters {
  return { open: true, tag, sort: f.sort };
}

/** The line under the shelf: how many samples anyone sees, and where the adult ones are. */
export function shelfNote(open: number, adultOnly: number, adult: boolean): string {
  return adult
    ? `All ${open + adultOnly} sample games are shown, the ${adultOnly} adult ones included.`
    : `${open} sample games are open to everyone. ${adultOnly} adult ones stay behind the date-of-birth check.`;
}

/** Filters that count as "set" for Clear filters (not the extra row's toggle, not the order). */
export function anyActive(f: Filters): boolean {
  return Object.entries(f).some(([k, v]) => v && k !== 'open' && k !== 'sort');
}

/** How many of the extra row's filters are set (the More (n) count). */
export function extraCount(f: Filters): number {
  return (['access', 'fallback', 'safe', 'work', 'tag'] as const).filter((k) => f[k]).length;
}
