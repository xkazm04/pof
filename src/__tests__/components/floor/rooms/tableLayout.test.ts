import { describe, expect, it } from 'vitest';
import { layoutTable, type TableNeeds } from '@/components/floor/rooms/model/tableLayout';
import { nextMove, progressOf, progressWords } from '@/components/floor/rooms/model/progress';
import { indexRoom } from '@/components/floor/rooms/model/catalog';
import { sortKind, sortWords } from '@/components/floor/rooms/model/columns';
import type { FloorL1 } from '@/lib/floor/types';

const facet = (label: string) => ({ label, word: 7, sorted: false, marks: 0 });
const base: TableNeeds = {
  width: 1150, name: 240, sentence: false, lined: true, line: 400, share: 1, pre: [], post: [], steps: 11,
  attrs: [{ key: 'rarity', label: 'Rarity', width: 110, numeric: false }, { key: 'type', label: 'Type', width: 110, numeric: false }],
  facets: ['Brief', 'Design', 'Art / icon', 'Mesh', 'In engine'].map(facet),
};

describe('the room table shares its width', () => {
  it('fits what it draws at every width, and gives up the line, then the words, then the bars', () => {
    const seen = [1600, 1150, 872, 700, 560].map((width) => ({ width, ...layoutTable({ ...base, width }) }));
    for (const x of seen.slice(0, 4)) expect(x.minWidth).toBeLessThanOrEqual(x.width);
    expect(seen.map((x) => x.lined)).toEqual([true, true, false, false, false]);
    expect(seen.map((x) => x.compact)).toEqual([false, false, false, true, true]);
    expect(seen.map((x) => x.spark)).toEqual([true, true, true, true, false]);
  });
  it('caps the line, so the states stay near the name on a wide screen', () => {
    expect(layoutTable({ ...base, width: 2400, line: 5000 }).template).toContain('minmax(150px,640px)');
    expect(layoutTable({ ...base, width: 2400, line: 260 }).template).toContain('minmax(150px,260px)');
  });
});

describe('how far a record is, in words', () => {
  it('counts unknown apart and leaves out what does not apply', () => {
    expect(progressWords(progressOf(['done', 'partial', 'n/a']))).toBe('1 of 2');
    expect(progressWords(progressOf(['missing', 'unknown', 'unknown']))).toBe('0 of 1, 2 unknown');
    expect(progressWords(progressOf(['unknown']))).toBe('1 unknown');
  });
  it('names one thing to do: the first open step of the record', () => {
    const room = { gameId: 'g', node: 'items', title: 'Items', source: 's', real: true, kindHint: 'table', rows: [
      { id: 'a', name: 'Bow', coverage: { concept: 'missing', 'step:Concept Brief': 'missing', 'step:Icon 2D Art': 'missing' } },
      { id: 'b', name: 'Axe', coverage: { concept: 'done', 'step:Concept Brief': 'done', 'step:Icon 2D Art': 'partial' } },
    ], facets: [{ key: 'concept', label: 'Brief', source: 's', group: 'owner', measured: true }, { key: 'step:Concept Brief', label: 'Concept Brief', source: 's', group: 'step', measured: true }, { key: 'step:Icon 2D Art', label: 'Icon 2D Art', source: 's', group: 'step', measured: true }] } as FloorL1;
    const idx = indexRoom(room);
    expect(nextMove(idx, idx.entries[0], ['Brief'], 0)?.text).toBe('start the concept brief');
    expect(nextMove(idx, idx.entries[1], ['Brief'], 0)?.text).toBe('finish the icon 2D art');
  });
});

describe('what a sort is called', () => {
  it('ranks a rarity, sizes a number, spells a text', () => {
    expect(sortWords(sortKind({ key: 'rarity', numeric: false }), true)).toBe('rarest first');
    expect(sortWords(sortKind({ key: 'level', numeric: true }), false)).toBe('lowest first');
    expect(sortWords(sortKind({ key: 'type', numeric: false }), false)).toBe('A to Z');
  });
});
