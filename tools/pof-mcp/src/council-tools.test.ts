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

test('pof_council_run without the owner\'s yes starts nothing and says what would run', async () => {
  const posts: unknown[] = [];
  const seats = [{ cli: 'claude', model: 'm-a', effort: 'high', label: 'A high' }, { cli: 'codex', model: 'm-b', effort: 'low', label: 'B low' }];
  const limits = { runMinutes: 60, seatMinutes: { text: 10, image: 10, spike: 40 } };
  const pof = {
    get: async () => ({ presets: [{ id: 'two', seats }], limits }),
    post: async (_p: string, body: unknown) => { posts.push(body); return { id: 'cr-9' }; },
  } as unknown as PofClient;
  const args = { mode: 'attempts', kind: 'spike', prompt: 'x', preset: 'two', outDir: 'C:/x' };
  const out = await tool('pof_council_run').handler(args, pof) as Record<string, unknown>;
  assert.deepEqual(posts, []);
  assert.equal(out.started, false);
  assert.deepEqual(out.wouldRun, { mode: 'attempts', kind: 'spike', seats, modelCalls: 2, timeLimitMinutes: { wholeRun: 60, eachSeat: 40 } });
  assert.match(String(out.next), /confirmed: true/);
  await assert.rejects(tool('pof_council_run').handler({ ...args, preset: 'no' }, pof), /unknown council preset/);
  await tool('pof_council_run').handler({ ...args, confirmed: true }, pof);
  assert.equal((posts[0] as Record<string, unknown>).confirmed, true);
});
