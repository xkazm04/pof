import test from 'node:test';
import assert from 'node:assert/strict';
import { PIPELINE_TOOLS } from './tools/pipeline.js';
import type { ToolDef } from './tools/shared.js';
import { PofApiError, type PofClient } from './pofClient.js';

/** The catalog pipeline family: what each tool sends, and what it hands back to the agent. */

interface Call { method: 'GET' | 'POST'; path: string; body?: Record<string, unknown> }

function recorder(reply: unknown = {}) {
  const calls: Call[] = [];
  const pof = {
    get: async (path: string) => { calls.push({ method: 'GET', path }); return reply; },
    post: async (path: string, body: Record<string, unknown>) => { calls.push({ method: 'POST', path, body }); return reply; },
  } as unknown as PofClient;
  return { pof, calls };
}

function tool(name: string): ToolDef {
  const t = PIPELINE_TOOLS.find((x) => x.name === name);
  assert.ok(t, `tool ${name} not registered`);
  return t!;
}

// ── pof_drain_gates: a scope the caller stated always reaches the route ───────

/** Every one of these used to be dropped, so the route saw a wider drain than the caller named. */
const MISTYPED_SCOPES: Array<Record<string, unknown>> = [
  { entityId: 42 },
  { catalogId: 'items', entityId: '' },
  { catalogId: 'items', entityIds: 'item-1' },
  { catalogId: 'items', entityIds: [] },
  { tier: 3 },
  { limit: '2' },
  { autoCapture: true },
];

for (const args of MISTYPED_SCOPES) {
  test(`pof_drain_gates forwards ${JSON.stringify(args)} so the route can refuse it, never a wider drain`, async () => {
    const { pof, calls } = recorder();
    await tool('pof_drain_gates').handler(args, pof);
    assert.deepEqual(calls[0].body, args);
  });
}

test('pof_drain_gates with no arguments is the explicit global drain', async () => {
  const { pof, calls } = recorder();
  await tool('pof_drain_gates').handler({ catalogId: undefined, entityId: null }, pof);
  assert.deepEqual(calls[0].body, {});
});

test('pof_drain_gates allowSpawn picks the spawn executor', async () => {
  const { pof, calls } = recorder();
  await tool('pof_drain_gates').handler({ catalogId: 'items', allowSpawn: true, limit: 2 }, pof);
  assert.deepEqual(calls[0].body, { catalogId: 'items', allowSpawn: true, limit: 2, executor: 'spawn' });
});

// ── settle: the act a step's `settle.kind: "settle"` names ───────────────────

const SETTLE_ROW = (step: string, from: string, to: string) => ({ catalogId: 'items', entityId: 'item-1', step, from, to, reason: 'x' });
const SETTLE_REPLY = {
  catalogId: 'items',
  plan: {
    passes: [
      { pass: 'bind-icons', examined: 60, lifts: 1, drops: 0, moves: [{ label: 'deferred → pass', count: 1 }], cause: null, rows: [SETTLE_ROW('Icon', 'deferred', 'pass'), ...Array.from({ length: 59 }, () => SETTLE_ROW('Other', 'pass', 'pass'))] },
      { pass: 'verify-static', examined: 50, lifts: 0, drops: 50, moves: [], cause: 'UE root not resolved', rows: Array.from({ length: 50 }, (_, i) => SETTLE_ROW(`S${i}`, 'pass', 'deferred')) },
    ],
    totals: { lifts: 1, drops: 50 },
  },
  bindIcons: { results: ['the same rows again'] },
  ueRoot: null,
  remaining: [{ drain: 3, needs: 'running UE editor (bridge)' }],
};

test('pof_settle_preview reads the plan and returns only the rows that move', async () => {
  const { pof, calls } = recorder(SETTLE_REPLY);
  const out = await tool('pof_settle_preview').handler({ catalogId: 'items', entityId: 'item-1' }, pof) as Record<string, any>;
  assert.deepEqual(calls, [{ method: 'GET', path: '/api/pipeline-artifacts/settle?catalogId=items&entityId=item-1' }]);
  assert.deepEqual(out.totals, { lifts: 1, drops: 50 });
  assert.equal(out.passes[0].examined, 60);
  assert.deepEqual(out.passes[0].moved.map((r: { step: string }) => r.step), ['Icon']);
  assert.equal(out.passes[0].movedNotShown, 0);
  assert.equal(out.passes[1].moved.length, 40);
  assert.equal(out.passes[1].movedNotShown, 10);
  assert.equal(out.passes[1].cause, 'UE root not resolved');
  assert.deepEqual(out.remaining, SETTLE_REPLY.remaining);
  assert.equal('bindIcons' in out, false);
  assert.match(out.note, /confirmDrops: 50/, 'the preview must say how to apply it');
});

test('pof_settle_apply posts the scope and the drop count the caller confirmed, as stated', async () => {
  const { pof, calls } = recorder(SETTLE_REPLY);
  await tool('pof_settle_apply').handler({ catalogId: 'items' }, pof);
  await tool('pof_settle_apply').handler({ catalogId: 'items', entityId: 'item-1', confirmDrops: 0 }, pof);
  assert.deepEqual(calls.map((c) => c.body), [{ catalogId: 'items' }, { catalogId: 'items', entityId: 'item-1', confirmDrops: 0 }]);
  assert.equal(tool('pof_settle_apply').annotations.destructiveHint, true);
});

test('a settle never widens: an empty entityId is refused, not turned into the whole catalog', async () => {
  for (const name of ['pof_settle_preview', 'pof_settle_apply']) {
    const { pof, calls } = recorder(SETTLE_REPLY);
    await assert.rejects(async () => tool(name).handler({ catalogId: 'items', entityId: '' }, pof), /entityId/);
    assert.equal(calls.length, 0, name);
  }
});

// ── pof_drain_queue: what a drain would run, before it boots an editor ───────

test('pof_drain_queue counts the waiting gates and lists the first of them', async () => {
  const jobs = Array.from({ length: 30 }, (_, i) => ({
    catalogId: i < 20 ? 'items' : 'bestiary', entityId: `e${i}`, step: 'Test Gate', tier: i < 25 ? 'L3' : 'L4', testName: `VS${i}`, reason: 'a long reason', scenario: { key: 'big' },
  }));
  const { pof, calls } = recorder(jobs);
  const out = await tool('pof_drain_queue').handler({ tier: 'L3', catalogId: 'items', limit: 2 }, pof) as Record<string, any>;
  assert.equal(calls[0].path, '/api/pipeline-artifacts/drain?tier=L3&catalogId=items');
  assert.equal(calls[0].method, 'GET');
  assert.equal(out.total, 30);
  assert.deepEqual(out.byTier, { L3: 25, L4: 5 });
  assert.deepEqual(out.byCatalog, { items: 20, bestiary: 10 });
  assert.deepEqual(out.gates, [0, 1].map((i) => ({ catalogId: 'items', entityId: `e${i}`, step: 'Test Gate', tier: 'L3', testName: `VS${i}` })));
  assert.equal(out.notShown, 28);
});

test('pof_drain_queue sends an empty scope key on, so the route refuses it instead of previewing more', async () => {
  const { pof, calls } = recorder([]);
  await tool('pof_drain_queue').handler({ catalogId: 'items', entityId: '' }, pof);
  assert.equal(calls[0].path, '/api/pipeline-artifacts/drain?catalogId=items&entityId=');
});

// ── pof_get_acceptance: verdicts, not the stored content ─────────────────────

const STORED = Array.from({ length: 50 }, (_, i) => ({
  catalogId: 'items', entityId: `item-${i % 5}`, step: `Step ${i}`, status: i % 2 ? 'pass' : 'fail', tier: 'L1', reason: 'r', updatedAt: 't',
  data: { text: 'x'.repeat(4000) }, ueAssets: ['/Game/Items/A'], contentHash: 'h',
}));

test('pof_get_acceptance returns each verdict without the step content', async () => {
  const { pof } = recorder(STORED);
  const out = await tool('pof_get_acceptance').handler({ catalogId: 'items' }, pof) as Record<string, any>;
  assert.deepEqual(out.steps[0], { entityId: 'item-0', step: 'Step 0', status: 'fail', tier: 'L1', reason: 'r', updatedAt: 't', ueAssets: ['/Game/Items/A'] });
  assert.deepEqual(out.summary, { total: 50, pass: 25, pending: 0, fail: 25, deferred: 0 });
  const size = JSON.stringify(out).length;
  assert.ok(size < 10_000, `${size} characters for 50 verdicts`);
});

test('pof_get_acceptance caps a wide read and counts the rest; full: true returns the stored rows', async () => {
  const many = Array.from({ length: 5 }, () => STORED).flat();
  const wide = await tool('pof_get_acceptance').handler({ catalogId: 'items' }, recorder(many).pof) as Record<string, any>;
  assert.equal(wide.steps.length, 200);
  assert.equal(wide.stepsNotShown, 50);
  assert.equal(wide.summary.total, 250);
  const full = await tool('pof_get_acceptance').handler({ catalogId: 'items', entityId: 'item-1', full: true }, recorder(STORED).pof) as Record<string, any>;
  assert.deepEqual(full.steps, STORED);
});

// ── a misspelt catalog or entity is not an empty one ─────────────────────────

/** An app whose artifact reads answer "nothing" for any name, and whose entity list knows the real ones. */
function emptyReads() {
  const paths: string[] = [];
  const pof = {
    get: async (p: string) => {
      paths.push(p);
      if (p.startsWith('/api/catalog/entities')) {
        if (!p.includes('catalogId=items')) throw new PofApiError('Unknown catalog: item. Known: items, spellbook', 404);
        return [{ id: 'item-1' }, { id: 'item-2' }];
      }
      if (p.startsWith('/api/pipeline-artifacts/settle')) return { ...SETTLE_REPLY, plan: { passes: [], totals: { lifts: 0, drops: 0 } } };
      return [];
    },
  } as unknown as PofClient;
  return { pof, paths };
}

for (const name of ['pof_get_acceptance', 'pof_drain_queue', 'pof_settle_preview']) {
  test(`${name} names a catalog or an entity that does not exist instead of answering "nothing"`, async () => {
    await assert.rejects(async () => tool(name).handler({ catalogId: 'item' }, emptyReads().pof), /Unknown catalog: item/);
    await assert.rejects(async () => tool(name).handler({ catalogId: 'items', entityId: 'item1' }, emptyReads().pof), /no entity "item1".*item-1/);
    const { pof, paths } = emptyReads();
    assert.ok(await tool(name).handler({ catalogId: 'items', entityId: 'item-1' }, pof), 'a real entity with nothing yet is a real empty answer');
    assert.equal(paths.length, 2);
  });
}

test('work stored under a name the entity list does not have is not called unknown', async () => {
  // The artifact store takes any id, so a row can outlive its entity, or belong to a catalog with no list at all.
  const settled = { ...SETTLE_REPLY, plan: { passes: [], totals: { lifts: 0, drops: 0 } } };
  const pof = {
    get: async (p: string) => {
      if (p.startsWith('/api/catalog/entities')) {
        if (!p.includes('catalogId=items')) throw new PofApiError('Unknown catalog: loot-filter', 404);
        return [{ id: 'item-1' }];
      }
      if (p.startsWith('/api/pipeline-artifacts/settle')) return settled;
      return p.startsWith('/api/pipeline-artifacts/drain') ? [] : [{ entityId: 'item-old', step: 'Icon', status: 'pass' }];
    },
  } as unknown as PofClient;
  for (const name of ['pof_drain_queue', 'pof_settle_preview']) {
    for (const args of [{ catalogId: 'items', entityId: 'item-old' }, { catalogId: 'loot-filter' }]) {
      assert.ok(await tool(name).handler(args, pof), `${name} ${JSON.stringify(args)}`);
    }
  }
});

test('gate evidence and a drain refuse a misspelt scope too, and a batch names each id it does not know', async () => {
  const app = () => {
    const { pof } = emptyReads();
    return {
      ...pof,
      get: async (p: string) => p.startsWith('/api/pipeline-artifacts/drain/evidence') ? { rows: [], missing: [] } : pof.get(p),
      post: async () => ({ ran: 0, passed: 0, failed: 0, deferred: 0, skipped: 0, screenshots: [], results: [] }),
    } as unknown as PofClient;
  };
  for (const name of ['pof_gate_evidence', 'pof_drain_gates']) {
    await assert.rejects(async () => tool(name).handler({ catalogId: 'item' }, app()), /Unknown catalog: item/, name);
    await assert.rejects(async () => tool(name).handler({ catalogId: 'items', entityId: 'item1' }, app()), /no entity "item1"/, name);
    assert.ok(await tool(name).handler({ catalogId: 'items', entityId: 'item-1' }, app()), `${name}: nothing waiting is a real answer`);
  }
  await assert.rejects(async () => tool('pof_drain_gates').handler({ catalogId: 'items', entityIds: ['item-1', 'item2', 'item3'] }, app()), /no entity "item2", "item3"/);
});

test('a batch drain that ran some entities still names the ids nobody knows', async () => {
  const { pof } = emptyReads();
  const app = { ...pof, post: async () => ({ ran: 1, passed: 1, results: [{ job: { entityId: 'item-1' } }] }) } as unknown as PofClient;
  const drain = async (entityIds: string[]) => await tool('pof_drain_gates').handler({ catalogId: 'items', entityIds }, app) as { passed: number; unknownEntityIds?: string[] };
  const out = await drain(['item-1', 'item2']);
  assert.equal(out.passed, 1, 'the verdicts of the others still come back');
  assert.deepEqual(out.unknownEntityIds, ['item2']);
  assert.equal('unknownEntityIds' in await drain(['item-1', 'item-2']), false);
});

test('an answer with rows costs no second request', async () => {
  const { pof, calls } = recorder(STORED);
  await tool('pof_get_acceptance').handler({ catalogId: 'items' }, pof);
  assert.equal(calls.length, 1);
});

test('an unknown catalog says which tool lists the known ones', async () => {
  const pof = { get: async () => { throw new PofApiError('Unknown catalog: item', 404); }, post: async () => { throw new PofApiError('Unknown catalog: item', 404); } } as unknown as PofClient;
  const step = { catalogId: 'item', entityId: 'item-1', step: 'Icon' };
  for (const [name, args] of [['pof_list_entities', { catalogId: 'item' }], ['pof_get_step', step], ['pof_submit_artifact', { ...step, data: { a: 1 } }]] as const) {
    await assert.rejects(async () => tool(name).handler(args, pof), /Unknown catalog: item.*pof_list_catalogs/, name);
  }
});
