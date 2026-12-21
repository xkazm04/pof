import { describe, expect, it } from 'vitest';
import { floorFixture, FIXTURE_GAME_IDS } from '@/lib/floor/fixtures';
import { buildPlanModel } from '@/components/floor/plan/model';
import { draft } from '@/components/floor/plan/draft';
import { summarize } from '@/components/floor/plan/summary';
import { fitView, levelFor } from '@/components/floor/plan/geometry';
import { snapshotFor } from '@/components/floor/plan/snapshot';
import { artResolver, universalArt } from '@/components/floor/plan/symbols';

describe('plan model (L0)', () => {
  it.each(FIXTURE_GAME_IDS)('%s: every area becomes one room on its own lots, none overlapping the Hall or each other', (g) => {
    const { plan, sums } = buildPlanModel(floorFixture(g).l0);
    expect(plan.rooms).toHaveLength(sums.length);
    const taken = new Set<string>(['0,0', '1,0', '0,1', '1,1']);
    for (const r of plan.rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      expect(taken.has(`${x},${y}`)).toBe(false);
      taken.add(`${x},${y}`);
    }
  });

  it('an unmeasured area carries no number, bar or percent', () => {
    for (const g of FIXTURE_GAME_IDS) {
      const l0 = floorFixture(g).l0;
      for (const a of l0.areas.filter((x) => x.state !== 'measured' && x.state !== 'partial')) {
        const s = summarize(a, l0.images);
        expect(s.value).toBeUndefined();
        expect(s.progress).toBeUndefined();
        expect(s.valueText).toBe('');
      }
    }
  });

  it('a lore room shows its written share in its own words, not a count', () => {
    const s = summarize({
      id: 'codex', group: 'story', label: 'Codex / lore', state: 'measured',
      note: '31% of facets written (183 of 598, 166 started); 21 named holes. Measured from the lore document',
      metrics: [
        { label: 'lore entries', value: 103, breakdown: { characters: 50, places: 28, factions: 10, threads: 15 } },
        { label: 'facets written', value: 31, unit: '%', of: 598, breakdown: { written: 183, started: 166, 'not written': 249 } },
        { label: 'holes', value: 21 },
      ],
    }, undefined);
    expect(s.sub).toBe('31% of facets written (183 of 598, 166 started)');
    expect(s.value).toBe(103);
    expect(s.unit).toBe('lore entries');
    expect(s.progress).toMatchObject({ done: 183, partial: 166, todo: 249 });
  });

  it('growth lots: a new area takes a free lot and never moves a placed room; a pinned lot is honoured', () => {
    const l0 = floorFixture('rtai').l0;
    const sums = l0.areas.map((a) => summarize(a, l0.images));
    const plan = draft(sums.slice(0, -1));
    const before = plan.rooms.map((r) => `${r.id}@${r.x},${r.y}`);
    const added = plan.place(sums[sums.length - 1]);
    expect(plan.rooms.slice(0, -1).map((r) => `${r.id}@${r.x},${r.y}`)).toEqual(before);
    expect(before.some((s) => s.endsWith(`@${added.x},${added.y}`))).toBe(false);
    const lot = plan.lots().find((l) => l.edge);
    const pinned = { ...sums[0], id: 'x-pinned', area: { ...sums[0].area, id: 'x-pinned', state: 'proposed' as const } };
    const r = plan.place({ ...pinned, state: 'proposed' }, lot);
    expect([r.x, r.y]).toEqual([lot?.x, lot?.y]);
  });

  it('zoom levels change with hysteresis (no flicker at the edges)', () => {
    expect(levelFor(1, 'plan')).toBe('plan');
    expect(levelFor(0.93, 'plan')).toBe('plan');
    expect(levelFor(0.89, 'plan')).toBe('overview');
    expect(levelFor(0.93, 'overview')).toBe('overview');
    expect(levelFor(1.5, 'detail')).toBe('detail');
    expect(levelFor(1.5, 'plan')).toBe('plan');
    expect(levelFor(1.6, 'plan')).toBe('detail');
  });

  it('a snapshot is rebuilt only when a box key changes, never per frame', () => {
    const { plan, groups } = buildPlanModel(floorFixture('rtai').l0);
    const fit = fitView(plan, plan.wings(plan.lots()), { width: 1440, height: 750 }, null);
    const a = snapshotFor(fit, fit.k, plan, groups, null);
    const same = snapshotFor({ ...fit, tx: fit.tx + 0.4 }, fit.k, plan, groups, a);
    expect(same).toBe(a);
    const detail = snapshotFor({ ...fit, k: fit.k * 1.85 }, fit.k, plan, groups, a);
    expect(detail.level).toBe('detail');
    expect(Object.values(detail.rooms).every((b) => b.shape === 'detail')).toBe(true);
  });

  it('symbols: a theme art set wins for its keys and falls back to the universal set', () => {
    const art = artResolver({ schema: 'pof.theme/1', extends: 'universal', tokens: {}, art: { set: 'rtai', keys: ['weapons'], dir: 'poof/floor-art' } }, (p) => `/m?path=${p}`);
    expect(art('weapons')).toEqual({ src: '/m?path=poof/floor-art/weapons.webp', fallback: universalArt('weapons') });
    expect(art('codex', 'ghost')).toEqual({ src: '/floor/art/codex-ghost.webp' });
    expect(artResolver(null, (p) => p)('weapons', 'plan').src).toBe('/floor/art/weapons-plan.webp');
  });
});
