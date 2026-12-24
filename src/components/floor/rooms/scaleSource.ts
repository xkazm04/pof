/**
 * The synthetic scale set as a `FloorSource` (owner decision 6: dev and test only, reachable only by a dev flag the
 * shell exposes, never in the product header). It serves the pseudo-game `scale`: one plan area per synthetic
 * collection (labelled synthetic, figures = its entry count), the collections from `makeScaleCollections`, no L2
 * pages, no lore, no theme. `scale: 10` is the 10x performance gate (64,760 rows).
 */
import type { PofTheme } from '@pof-std/contracts';
import { fixtureSource, type FloorSource } from '../data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import { makeScaleCollections, SCALE_GAME_ID, type ScaleOptions } from '@/lib/floor/fixtures/scale';
import type { FloorL0, FloorL1 } from '@/lib/floor/types';
import type { Result } from '@/types/result';

const ok = <T,>(data: T): Promise<Result<T, string>> => Promise.resolve({ ok: true, data } as Result<T, string>);
const no = <T,>(error: string): Promise<Result<T, string>> => Promise.resolve({ ok: false, error } as Result<T, string>);

/** The plan of the synthetic set: Pillars' groups, one measured area per collection. */
export function scalePlan(collections: readonly FloorL1[]): FloorL0 {
  const pof = floorFixture('pof').l0;
  const groupOf = (node: string) => pof.areas.find((a) => a.id === node)?.group ?? 'assets';
  return {
    gameId: SCALE_GAME_ID,
    asOf: 'synthetic',
    meta: { title: 'Pillars \u00B7 Synthetic', genre: `${collections.reduce((t, c) => t + c.rows.length, 0).toLocaleString('en-US')} synthetic rows`, engine: 'Scale preview', maturity: 'Fixture' },
    groups: pof.groups,
    areas: collections.map((c) => ({
      id: c.node, group: groupOf(c.node), label: c.title.replace(/ \(synthetic\)$/, ''), state: 'measured' as const,
      metrics: [{ label: 'entries', value: c.rows.length }], source: c.source, note: c.proposedNode ? 'Room only in the synthetic set' : 'Synthetic scale fixture',
    })),
    hall: {
      pendingDecisions: { state: 'no-source', note: 'The synthetic set models collections only: it has no decision snapshot.' },
      workingAgents: { state: 'measured', value: 0, source: 'synthetic: no lane runner' },
    },
    structure: { source: 'derived' },
  };
}

/** A `FloorSource` serving only the synthetic pseudo-game; any other game id is refused (never mixed in). */
export function scaleSource(opts: ScaleOptions = {}): FloorSource {
  let cached: { collections: FloorL1[]; plan: FloorL0 } | null = null;
  const data = () => {
    if (!cached) {
      const collections = makeScaleCollections(floorFixture('pof').l1, opts);
      cached = { collections, plan: scalePlan(collections) };
    }
    return cached;
  };
  const only = (g: string) => g === SCALE_GAME_ID;
  return {
    l0: (g) => (only(g) ? ok(data().plan) : no(`the scale source serves only "${SCALE_GAME_ID}"`)),
    l1: (g, room) => (only(g) ? ok(data().collections.find((c) => c.node === room) ?? null) : no(`not "${SCALE_GAME_ID}"`)),
    l2Index: (g) => (only(g) ? ok({}) : no(`not "${SCALE_GAME_ID}"`)),
    l2: (g) => (only(g) ? ok(null) : no(`not "${SCALE_GAME_ID}"`)),
    lore: (g) => (only(g) ? ok(null) : no(`not "${SCALE_GAME_ID}"`)),
    story: (g) => (only(g) ? ok(null) : no(`not "${SCALE_GAME_ID}"`)),
    combat: (g) => (only(g) ? ok(null) : no(`not "${SCALE_GAME_ID}"`)),
    hall: (g) => (only(g) ? no('the synthetic set has no hall snapshot') : no(`not "${SCALE_GAME_ID}"`)),
    theme: (g) => (only(g) ? ok<PofTheme | null>(null) : no(`not "${SCALE_GAME_ID}"`)),
    mediaUrl: fixtureSource.mediaUrl,
  };
}
