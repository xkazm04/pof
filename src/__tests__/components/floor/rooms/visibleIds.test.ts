import { describe, expect, it } from 'vitest';
import type { FloorL1 } from '@/lib/floor/types';
import { visibleRowIds } from '@/components/floor/rooms/model/visibleIds';

const row = (i: number, art: 'done' | 'missing', rarity: string) => ({ id: `r${i}`, name: `Sword ${i}`, rarity, coverage: { art } });
const room = (n: number): FloorL1 => ({
  gameId: 'pof', node: 'items', title: 'Items', source: 's', real: true, kindHint: 'library',
  rows: Array.from({ length: n }, (_, i) => row(i, i % 2 ? 'done' : 'missing', i % 3 ? 'rare' : 'common')),
  facets: [{ key: 'art', label: 'Art', source: 's', measured: true }],
});

describe('the rows an address shows', () => {
  it('gives the default list without list state: a long library shows its gaps, over every page', () => {
    const ids = visibleRowIds(room(300), '?at=items');
    expect(ids).toHaveLength(150);
    expect(ids.slice(0, 3)).toEqual(['r0', 'r2', 'r4']);
  });
  it('follows search, filter, sort and the coverage choice in the address', () => {
    expect(visibleRowIds(room(30), '?list=items&show=all&sort=-name').slice(0, 2)).toEqual(['r29', 'r28']);
    expect(visibleRowIds(room(30), '?list=items&show=all&f=rarity:common')).toHaveLength(10);
    expect(visibleRowIds(room(30), '?list=items&q=sword+17&show=all')).toEqual(['r17']);
  });
  it('ignores list state of another room', () => {
    expect(visibleRowIds(room(30), '?list=props&q=nothing')).toHaveLength(15);
  });
});
