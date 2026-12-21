import { describe, expect, it } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';
import { indexGame, search } from '@/components/floor/find/findIndex';

const fx = floorFixture('rtai');
const docs = indexGame({ gameId: 'rtai', l0: fx.l0, l1: fx.l1, l2Index: fx.l2.index, lore: fx.lore ?? null, hall: fx.hall });

describe('Find index', () => {
  it('indexes areas, L1 rows, lore names and Hall matters, each with its destination', () => {
    const kinds = new Set(docs.map((d) => d.kind));
    expect([...kinds].sort()).toEqual(['area', 'hall', 'lore', 'row']);
    expect(docs.find((d) => d.kind === 'area' && d.id === 'characters')?.at).toEqual({ layer: 'room', room: 'characters' });
    expect(docs.find((d) => d.kind === 'hall')?.at.layer).toBe('hall');
  });

  it('a row with an L2 page opens it; the name ranks first', () => {
    const hits = search(docs, 'rivet', { gameId: 'rtai' });
    expect(hits[0].name).toBe('Rivet');
    const row = hits.find((d) => d.kind === 'row' && d.id === 'rivet');
    expect(row?.at).toEqual({ layer: 'item', room: 'characters', kind: 'character', key: 'rivet' });
  });

  it('state filters: unknown is never a gap', () => {
    const incomplete = search(docs, 'incomplete', { gameId: 'rtai' });
    expect(incomplete.length).toBeGreaterThan(0);
    for (const d of incomplete) expect(d.states.some((s) => s === 'missing' || s === 'partial')).toBe(true);
    for (const d of search(docs, 'missing:art', { gameId: 'rtai' })) expect(d.facets?.some((f) => /art/i.test(f.label) && f.state === 'missing')).toBe(true);
  });

  it('scopes by kind and game', () => {
    expect(search(docs, '', { gameId: 'rtai', kind: 'area' }).every((d) => d.kind === 'area')).toBe(true);
    expect(search(docs, '', { gameId: 'rtai', game: 'pof' })).toEqual([]);
  });
});
