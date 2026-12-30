import type { CanonEntry } from '@/lib/series/canonShape';
import type { CarryState, EntryCarry, PartCarry, Stand } from '@/lib/series/carry';
import type { Series, SeriesPart } from '@/lib/series/seriesShape';
import type { SetSeriesRulesBody } from '@/lib/game-status/ruleShape';

export interface SeriesPartRead extends SeriesPart {
  known: boolean;
  counts: PartCarry['counts'];
}

export interface SeriesRead extends Series {
  parts: SeriesPartRead[];
}

export interface SeriesListRead { series: Series[] }

export interface CanonRow extends CanonEntry { carry: Record<string, EntryCarry> }
export interface CanonRead { entries: CanonRow[]; total: number; offset: number; nextOffset: number | null }
export interface CanonQuery { part?: string; state?: CarryState; kind?: CanonEntry['kind']; offset?: number; entry?: string }
export type StandInput = Omit<Stand, 'by' | 'at'>;

export type SeriesWrite = { by?: string; owner?: boolean } & (
  | { op: 'setSeries'; series: Omit<Series, 'id'> & { id?: string } }
  | { op: 'setCanon'; entries: CanonEntry[] }
  | { op: 'removeCanon'; ids: string[]; reason: string }
  | { op: 'carry'; stands: StandInput[] }
  | ({ op: 'setSeriesRules' } & SetSeriesRulesBody)
);

export const CARRY_ROOM = 'carries-over';

export function seriesHref(id: string, options: { part?: string; entry?: string } = {}): string {
  const query = new URLSearchParams();
  if (options.part) query.set('part', options.part);
  if (options.entry) query.set('entry', options.entry);
  const search = query.toString();
  return `/series/${encodeURIComponent(id)}${search ? '?' + search : ''}`;
}

export function sourceHref(id: string, game: string, node: string): string {
  return `${seriesHref(id)}/source?${new URLSearchParams({ game, node })}`;
}

export const CANON_KINDS = ['person', 'place', 'event', 'fact', 'look', 'sound', 'term'] as const;
