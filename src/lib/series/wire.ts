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
export interface CanonQuery { part?: string; state?: CarryState; kind?: CanonEntry['kind']; offset?: number }
export type StandInput = Omit<Stand, 'by' | 'at'>;

export type SeriesWrite = { by?: string; owner?: boolean } & (
  | { op: 'setSeries'; series: Omit<Series, 'id'> & { id?: string } }
  | { op: 'setCanon'; entries: CanonEntry[] }
  | { op: 'removeCanon'; ids: string[]; reason: string }
  | { op: 'carry'; stands: StandInput[] }
  | ({ op: 'setSeriesRules' } & SetSeriesRulesBody)
);
