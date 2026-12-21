import { describe, expect, it } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';
import { SCALE_GAME_ID, makeScaleCollections } from '@/lib/floor/fixtures/scale';
import { FloorL1Schema } from '@/lib/floor/types';

const base = () => floorFixture('pof').l1;

describe('synthetic scale set', () => {
  it('generates the prototype plan: 6,476 rows at scale 1, all labelled synthetic', () => {
    const cs = makeScaleCollections(base());
    expect(cs.reduce((t, c) => t + c.rows.length, 0)).toBe(6476);
    for (const c of cs) {
      expect(c.gameId).toBe(SCALE_GAME_ID);
      expect(c.synthetic).toBe(true);
      expect(c.real).toBe(false);
      expect(c.rows.every((r) => r.syn === true && r.id.startsWith('syn-'))).toBe(true);
      expect(FloorL1Schema.safeParse({ ...c, rows: c.rows.slice(0, 50) }).success).toBe(true);
    }
    expect(cs.filter((c) => c.proposedNode).map((c) => c.node).sort()).toEqual(['audio', 'props']);
  });

  it('is deterministic per seed and differs across seeds', () => {
    const a = makeScaleCollections(base(), { seed: 7 })[0].rows.slice(0, 20);
    const b = makeScaleCollections(base(), { seed: 7 })[0].rows.slice(0, 20);
    const c = makeScaleCollections(base(), { seed: 8 })[0].rows.slice(0, 20);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('reaches the 10x performance-gate volume', () => {
    const cs = makeScaleCollections(base(), { scale: 10 });
    expect(cs.reduce((t, c) => t + c.rows.length, 0)).toBe(64760);
  });

  it('keeps unmeasured owner facets unknown, never missing', () => {
    const cs = makeScaleCollections(base());
    for (const c of cs) {
      for (const f of c.facets.filter((x) => x.group === 'owner' && !x.measured)) {
        expect(new Set(c.rows.map((r) => r.coverage[f.key]))).toEqual(new Set(['unknown']));
      }
    }
  });
});
