/**
 * The `graph` family over the code seeds and stored rows worded for the engine: every page builds and parses, and no
 * text on it is internal wording (ROUND2 rule 4). Ids are not text; originals travel in `asWritten` for Sources.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphSchema, type GraphItem } from '@/lib/floor/model/l2/graph';
import type { PipelineArtifact } from '@/lib/pipeline-artifacts-db';

const arts = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock('@/lib/pipeline-artifacts-db', async (orig) => ({
  ...(await orig<typeof import('@/lib/pipeline-artifacts-db')>()),
  getArtifact: (c: string, e: string, s: string) => (arts.rows as PipelineArtifact[]).find((a) => a.catalogId === c && a.entityId === e && a.step === s) ?? null,
  listArtifactVerdicts: (c: string) => (arts.rows as PipelineArtifact[]).filter((a) => a.catalogId === c),
}));
vi.mock('@/lib/status/judge-verdicts-db', async (orig) => ({ ...(await orig<typeof import('@/lib/status/judge-verdicts-db')>()), listVerdicts: () => [] }));
vi.mock('@/lib/catalog-db', async (orig) => ({ ...(await orig<typeof import('@/lib/catalog-db')>()), listEntities: () => [] }));

import { buildSnapshot } from '@/lib/game-status/snapshot';
import { builtInGame } from '@/lib/games/registry';
import type { FloorGame } from '@/lib/floor/read/game';
import { l2Ctx } from '@/lib/floor/read/l2/entry';
import { internalWords } from '@/lib/floor/read/internalWords';
import { graphFamily } from '@/lib/floor/read/l2/graph';

const T0 = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); arts.rows = []; });
afterEach(() => { db.close(); });

function ctx(id: string) {
  const def = builtInGame(id);
  if (!def) throw new Error(`no game ${id}`);
  const game: FloorGame = { id, def, root: null, snapshot: buildSnapshot(id, T0, { db }), db, now: T0, dataIds: [id] };
  return l2Ctx(game);
}
const art = (catalogId: string, entityId: string, step: string, data: object) => arts.rows.push({ catalogId, entityId, step, data, ueAssets: [], status: 'pass', tier: 'L1' });

/** Fields that hold ids, or text that is read under Sources only. */
const NOT_TEXT = new Set(['l1', 'sources', 'asWritten', 'raw', 'key', 'id', 'edge', 'from', 'to', 'entry', 'at', 'nodes#checks', 'action', 'controls#bindings', 'control', 'layer']);
function texts(v: unknown, at: string, parent: string, out: string[]): string[] {
  if (typeof v === 'string') { const w = internalWords(v); if (w.length) out.push(`${at}: ${w.join(', ')} in "${v}"`); }
  else if (Array.isArray(v)) v.forEach((x) => texts(x, at, parent, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!NOT_TEXT.has(k) && !NOT_TEXT.has(`${k}#${parent}`)) texts(x, `${at}.${k}`, k, out);
  return out;
}

describe('graph pages', () => {
  it('build in both games without a word meant for the engine', () => {
    art('state-graph', 'anim-atk-combo1', 'State Graph', { graph: { nodes: [{ id: 'idle', label: 'IDLE \u2014 waits while IdleDwellTimer runs; UGA_Wait holds it' }, { id: 'dead', label: 'DEAD', terminal: true }], edges: [{ from: 'idle', to: 'dead', label: 'guard: HealthPct <= 0.0' }] } });
    art('state-graph', 'anim-atk-combo1', 'Transition Rules', { transitions: [{ from: 'idle', to: 'dead', effects: 'ResetEngagement(): FleeTimer := 0', ueConditionType: 'FStateTreeCompareFloatCondition(HealthPct <= 0.0)' }] });
    art('state-graph', 'anim-atk-combo1', 'Hook Points', { hooks: [{ state: 'idle', event: 'ENTER', type: 'VFX', binding: 'NS_AMCombo1_Glow spawns on S_TrailOrigin' }] });
    let n = 0;
    for (const g of ['pof', 'gtai']) {
      const c = ctx(g);
      for (const e of graphFamily.index(c)) {
        const item = graphFamily.page(c, 'graph', e.key)?.item;
        expect(GraphSchema.safeParse(item).success).toBe(true);
        expect(texts(item, e.key, '', [])).toEqual([]);
        n++;
      }
    }
    expect(n).toBeGreaterThan(50);
    const own = graphFamily.page(ctx('pof'), 'graph', 'anim-atk-combo1')?.item as GraphItem;
    expect(own.graph?.nodes[0].body).toBe('Waits while idle dwell timer runs.');
    expect(own.asWritten?.some((x) => x.text.includes('UGA_Wait'))).toBe(true);
  });
});
