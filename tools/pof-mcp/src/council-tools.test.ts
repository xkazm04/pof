import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNCIL_TOOLS } from './tools/council.js';
import type { PofClient } from './pofClient.js';

/** The council family over a stubbed client: finding a run again when its id is gone from the session. */

const tool = (name: string) => {
  const t = COUNCIL_TOOLS.find((x) => x.name === name);
  assert.ok(t, `tool ${name} not registered`);
  return t;
};

test('pof_council_runs lists runs by id without their outputs or their seats', async () => {
  const paths: string[] = [];
  const run = {
    id: 'cr-1', mode: 'attempts', state: 'done', origin: 'studio', blind: true, createdAt: 't0', endedAt: 't1', outDir: 'C:/x',
    brief: { prompt: `Design the dodge. ${'x'.repeat(500)}`, kind: 'text' },
    seats: [{ id: 's1', model: 'secret-model' }],
    outputs: [{ label: 'A', state: 'done', text: 'y'.repeat(9000) }, { label: 'B', state: 'failed' }, { label: 'C', state: 'done' }],
  };
  const pof = { get: async (p: string) => { paths.push(p); return { runs: [run] }; } } as unknown as PofClient;
  const out = await tool('pof_council_runs').handler({ origin: 'studio', limit: 5 }, pof) as { runs: Array<Record<string, unknown>> };
  assert.deepEqual(paths, ['/api/council/runs?origin=studio&limit=5']);
  assert.deepEqual(out.runs[0], {
    id: 'cr-1', mode: 'attempts', state: 'done', origin: 'studio', blind: true, createdAt: 't0', endedAt: 't1',
    kind: 'text', brief: `Design the dodge. ${'x'.repeat(101)}…`, outputs: { done: 2, failed: 1 },
  });
  assert.doesNotMatch(JSON.stringify(out), /secret-model/, 'a list must not name the seats of a blind run');
});
