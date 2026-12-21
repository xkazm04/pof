import { describe, expect, it } from 'vitest';
import { pagesOf } from '@/components/floor/l2/pager';
import type { DirEntry, Directory } from '@/components/floor/l2/directory';
import type { FloorL1 } from '@/lib/floor/types';

const row = (id: string, state: string, rarity: string) => ({ id, name: id, coverage: { made: state }, rarity });
const collection = {
  node: 'items', title: 'Items', kindHint: 'library', facets: [{ key: 'made', label: 'Made', source: 'x' }],
  rows: [row('sword', 'done', 'Rare'), row('ring', 'missing', 'Legendary'), row('bow', 'missing', 'Legendary'), row('gem', 'done', 'Legendary')],
} as unknown as FloorL1;
const e = (rowId: string, kind: string, key = rowId): DirEntry => ({ room: 'items', rowId, kind, key, name: rowId });
const dir: Directory = { gameId: 'g', index: {}, rooms: { items: 'Items' }, entries: [e('sword', 'weapon'), e('ring', 'item'), e('bow', 'weapon'), e('gem', 'item'), { ...e('far', 'item'), room: 'other' }] };
const names = (search: string, kind: string, key: string) => { const p = pagesOf(dir, collection, search, 'items', kind, key); return [p.list.map((x) => x.key).join(' '), p.at]; };

describe('the pager walks the list the reader came from', () => {
  it('goes across kinds in the order of the room', () => expect(names('?at=x&list=items&show=all&sort=source', 'item', 'ring')).toEqual(['sword ring bow gem', 1]));
  it('follows the coverage choice, the search and the sort', () => {
    expect(names('?list=items&show=gaps', 'weapon', 'bow')[0]?.toString().split(' ').sort()).toEqual(['bow', 'ring']);
    expect(names('?list=items&show=all&sort=-name', 'item', 'ring')).toEqual(['sword ring gem bow', 1]);
    expect(names('?list=items&show=all&sort=source&q=g', 'item', 'gem')[1]).toBeGreaterThanOrEqual(0);
  });
  it('a record the list does not show walks the room\u2019s own order', () => expect(names('?list=items&show=gaps', 'item', 'gem')).toEqual(['sword ring bow gem', 3]));
  it('without the room\u2019s rows it walks the records of its kind', () => {
    const p = pagesOf(dir, null, '', 'items', 'weapon', 'bow');
    expect([p.list.map((x) => x.key), p.at]).toEqual([['sword', 'bow'], 1]);
    expect(pagesOf(null, null, '', 'items', 'weapon', 'bow').at).toBe(-1);
  });
});
