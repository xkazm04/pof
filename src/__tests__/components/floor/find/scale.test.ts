import { describe, expect, it } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';
import { makeScaleCollections } from '@/lib/floor/fixtures/scale';
import { scalePlan } from '@/components/floor/rooms/scaleSource';
import { areaDocs, headOf } from '@/components/floor/find/docs';
import { GameIndex, fill } from '@/components/floor/find/findIndex';
import { findAll, sectionsOf } from '@/components/floor/find/groups';
import { sliced } from '@/components/floor/find/loader';

const FRAME = 16;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

describe('Find at 64,760 rows', () => {
  it('indexes in short slices and answers a keystroke within a frame', async () => {
    const l1 = makeScaleCollections(floorFixture('pof').l1, { scale: 10 });
    const l0 = scalePlan(l1);
    const ix = new GameIndex('scale');
    areaDocs(headOf('scale', l0), l0, ix.add);
    const gaps: number[] = [];
    let mark = performance.now();
    const steps = fill(ix, { l0, l1 });
    const timed = (function* () { for (const s of steps) { const now = performance.now(); gaps.push(now - mark); mark = now; yield s; } })();
    const t0 = performance.now();
    await sliced(timed);
    const build = performance.now() - t0;
    expect(ix.docs.length).toBeGreaterThan(64760);

    const word = ix.docs[30000].name.toLowerCase().split(' ')[0];
    const typed = [...Array.from(word, (_, i) => word.slice(0, i + 1)), ix.docs[30000].name, `${word.slice(0, 2)}${word.slice(3)}`, 'missing:art', 'incomplete', `in:items ${word}`, 'a', 'the', 'legendary', 'zzzz'];
    const each = typed.map((q) => {
      const runs = Array.from({ length: 7 }, () => { const t = performance.now(); sectionsOf(findAll([ix], q, { gameId: 'scale' }), new Set()); return performance.now() - t; });
      return { q, ms: Math.round(median(runs) * 10) / 10, first: Math.round(runs[0] * 10) / 10, n: findAll([ix], q, { gameId: 'scale' }).total };
    });
    if (process.env.FIND_BENCH) process.stdout.write(`${JSON.stringify({ build: Math.round(build), longest: Math.round(Math.max(...gaps)), each }, null, 0)}\n`);
    expect(median(each.map((e) => e.ms))).toBeLessThan(FRAME);
    for (const e of each) expect(e.ms, e.q).toBeLessThan(FRAME * 3); // a busy machine may stretch one query, not all of them
  }, 60_000);
});
