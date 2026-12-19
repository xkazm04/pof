import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCatalog, parseCatalogShard, parseWorld } from '@pof-std/contracts';
import { LEVELS_V1, forecastRoute } from '../src/index.ts';
import { catalog, shard, world } from './fixtureWorld.ts';

describe('forecastRoute', () => {
  it('forecasts the mini world', () => {
    const f = forecastRoute(world, catalog, [shard], 'rural-fast', LEVELS_V1, 1_048_576, true);
    expect(f).toMatchInlineSnapshot(`
      {
        "admittedBytes": 0,
        "initialBytes": 3549106,
        "peakBytes": 3549106,
        "routeMetres": 133.59180056141577,
        "transitions": 2,
        "turnovers": 0,
      }
    `);
  });

  it('counts a finer level of a texture once, as the difference', () => {
    const coarse = { ...LEVELS_V1, detailRadiusCells: -1, coarseAssetTexels: 32 };
    const fine = { ...LEVELS_V1, detailRadiusCells: 0, coarseAssetTexels: 32 };
    const a = forecastRoute(world, catalog, [shard], 'town-orbit', coarse, 1, true);
    const b = forecastRoute(world, catalog, [shard], 'town-orbit', fine, 1, true);
    expect(b.initialBytes + b.admittedBytes).toBeGreaterThan(a.initialBytes + a.admittedBytes);
    expect(b.peakBytes).toBeGreaterThanOrEqual(b.initialBytes);
    expect(b.peakBytes).toBeLessThanOrEqual(b.initialBytes + b.admittedBytes);
  });
});

const dir = process.env.POOF_TRIAL_WORLD_DIR ?? 'C:/Users/kazda/kiro/poof-trial-world';
const json = (rel: string): unknown => JSON.parse(readFileSync(join(dir, 'trial-1km', rel), 'utf8'));
function ok<T>(r: { ok: true; value: T } | { ok: false; issues: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
}

describe.skipIf(process.env.POF_TRIAL_WORLD !== '1')('the cooked 1 km world (POF_TRIAL_WORLD=1)', () => {
  it('rural-fast keeps at least five turnovers under levels-v1', () => {
    const w = ok(parseWorld(json('world.json')));
    const c = ok(parseCatalog(json(w.catalog.path)));
    const shards = c.shards.map((s) => ok(parseCatalogShard(json(s.path))));
    const f = forecastRoute(w, c, shards, 'rural-fast', LEVELS_V1, 838_860_800, true);
    const mib = (n: number): string => (n / 1048576).toFixed(1);
    console.log(`rural-fast levels-v1: initial ${mib(f.initialBytes)} MiB, peak ${mib(f.peakBytes)} MiB, admitted ${mib(f.admittedBytes)} MiB, turnovers ${f.turnovers.toFixed(2)}, transitions ${f.transitions}`);
    expect(f.turnovers).toBeGreaterThanOrEqual(5.0);
  }, 120_000);
});
