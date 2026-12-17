// The prototype's small text helpers (core.js), typed. Pure: used by server components and islands alike.
import type { AiMode } from '@m/data/types';
import type { ShelfFramework, ShelfGame, ShelfGenre } from './types';

export const pad = (n: number): string => String(n).padStart(2, '0');

/** `bullet-dodge` -> `Bullet dodge`. */
export const titleCase = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1).replaceAll('-', ' ');

export const isAdult = (g: ShelfGame): boolean => g.rating.audience === 'adult';
export const cost = (g: ShelfGame): 'Paid' | 'Free' => (g.commercial ? 'Paid' : 'Free');
export const audience = (g: ShelfGame): string => (isAdult(g) ? 'Adult 18+' : titleCase(g.rating.audience));
export const lengthOf = (g: ShelfGame): string => `${g.lengthMinutes} min${g.session === 'runs' ? ' / run' : ''}`;

export const AI_LABELS: Readonly<Record<AiMode, string>> = {
  none: 'No live AI',
  player: 'Your AI key',
  developer: 'Creator-hosted AI',
  device: 'On-device AI',
};

/** The shelf's lookups over the two frameworks and sixteen genres a page was given. */
export interface Catalog {
  readonly frameworks: readonly ShelfFramework[];
  readonly genres: readonly ShelfGenre[];
}

export function kind(c: Catalog, g: ShelfGame): string {
  return c.frameworks.find((f) => f.id === g.framework)?.name ?? g.framework;
}

export function genreOf(c: Catalog, g: ShelfGame): ShelfGenre | undefined {
  return c.genres.find((k) => k.id === g.genre);
}

/** The genre name, or the framework name for a game without a known genre (prototype `gname`). */
export function gname(c: Catalog, g: ShelfGame): string {
  return genreOf(c, g)?.name ?? kind(c, g);
}
