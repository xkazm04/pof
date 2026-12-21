import { describe, expect, it } from 'vitest';
import { parsePofTheme } from '@pof-std/contracts';
import { FIXTURE_GAME_IDS, FloorFixtureSchema, floorFixture, rawFloorFixture, rtaiThemeFixture } from '@/lib/floor/fixtures';
import { isGap, normalizeState } from '@/lib/floor/states';

const issuesOf = (value: unknown) => {
  const r = FloorFixtureSchema.safeParse(value);
  return r.success ? [] : r.error.issues.slice(0, 8).map((i) => `${i.path.join('.')}: ${i.message}`);
};

/** Every key whose value is null, anywhere: the absent-value convention omits them. */
function nullPaths(v: unknown, at = '$'): string[] {
  if (v === null) return [at];
  if (Array.isArray(v)) return v.flatMap((x, i) => nullPaths(x, `${at}[${i}]`));
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => nullPaths(x, `${at}.${k}`));
  return [];
}

describe('Floor Plan fixtures', () => {
  it.each(FIXTURE_GAME_IDS)('%s validates against the read-model schemas', (g) => {
    expect(issuesOf(rawFloorFixture(g))).toEqual([]);
  });

  it.each(FIXTURE_GAME_IDS)('%s carries no null (absent values are omitted keys)', (g) => {
    expect(nullPaths(rawFloorFixture(g))).toEqual([]);
  });

  it('keeps the honesty facts the owner named', () => {
    const pof = floorFixture('pof');
    // Pillars of Fortune has no decision source: never a 0.
    expect(pof.l0.hall.pendingDecisions.state).toBe('no-source');
    expect(pof.hall.game.decisions?.state).toBe('no-source');
    // Measured working agents are the real reading; demo agents are labelled demo.
    for (const g of FIXTURE_GAME_IDS) {
      const f = floorFixture(g);
      expect(f.l0.hall.workingAgents.value).toBe(0);
      expect(f.hall.agents.demo.every((a) => a.demo === true)).toBe(true);
    }
    // An unmeasured area carries no number.
    const unmeasured = floorFixture('rtai').l0.areas.filter((a) => a.state === 'no-source' || a.state === 'not-in-genre');
    expect(unmeasured.length).toBeGreaterThan(0);
    expect(unmeasured.flatMap((a) => a.metrics.filter((m) => typeof m.value === 'number'))).toEqual([]);
  });

  it('every L2 index entry points at a page the fixture carries', () => {
    for (const g of FIXTURE_GAME_IDS) {
      const { index, pages } = floorFixture(g).l2;
      const have = new Set(pages.map((p) => `${p.item.kind}:${p.key}`));
      const refs = Object.values(index).flatMap((rows) => Object.values(rows).flat());
      expect(refs.filter((r) => !have.has(`${r.kind}:${r.key}`))).toEqual([]);
    }
  });

  it('carries the survey captures on RTAI zone pages, and the economy items', () => {
    const rtai = floorFixture('rtai');
    expect(rtai.l2.pages.some((p) => p.item.kind === 'zone' && (p.item.survey?.length ?? 0) > 0)).toBe(true);
    const eco = rtai.l1.find((c) => c.node === 'economy');
    expect(eco?.economy?.length).toBeGreaterThan(0);
    // "Not stated" stays absent, never 0.
    expect(eco?.economy?.some((e) => e.value === undefined)).toBe(true);
  });

  it('counts unknown coverage as no gap', () => {
    const cells = FIXTURE_GAME_IDS.flatMap((g) => floorFixture(g).l1.flatMap((c) => c.rows.flatMap((r) => Object.values(r.coverage))));
    expect(cells.includes('unknown')).toBe(true);
    expect(cells.filter((s) => s === 'unknown').some((s) => isGap(normalizeState(s)))).toBe(false);
  });

  it('the RTAI theme fixture is a valid pof.theme/1', () => {
    const t = rtaiThemeFixture();
    expect(parsePofTheme(t).ok).toBe(true);
    expect(Object.keys(t.tokens)).toHaveLength(52);
    expect(t.art?.keys).toHaveLength(43);
  });
});
