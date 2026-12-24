'use client';

/** One side of the compare: the option's whole text and every picture, read from Poof when the docket's are partial. */
import { picturesOf, type Media } from './docket';
import type { CompareItem } from './MatchCompare';
import { useOptionDetail } from './useOptionDetail';

export interface Side { x: CompareItem; text: string | undefined; pictures: Media[] }

export function useSide(x: CompareItem | undefined): Side | undefined {
  const v = x?.variant;
  const partial = !!v && (!!v.longer || (v.holds ?? 0) > v.media.length);
  const state = useOptionDetail(v?.gameId ?? '', partial ? v.id : undefined);
  if (!x) return undefined;
  const d = partial && state.at === 'ready' ? state.data : undefined;
  const all = d?.files.filter((f) => f.kind === 'picture').map((f): Media => ({ path: f.url, kind: 'image' }));
  return { x, text: d ? d.body || undefined : x.text, pictures: all?.length ? all : v ? picturesOf(v) : x.cover ? [x.cover] : [] };
}
