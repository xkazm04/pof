import test from 'node:test';
import assert from 'node:assert/strict';
import { PIPELINE_TOOLS } from './tools/pipeline.js';
import type { ToolDef } from './tools/shared.js';
import type { PofClient } from './pofClient.js';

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
