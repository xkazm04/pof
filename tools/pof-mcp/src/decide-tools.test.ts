import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DECIDE_TOOLS, summarizeStudio } from './tools/decide.js';
import { groupOf } from './tools/index.js';
import type { ToolDef } from './tools/shared.js';
import type { PofClient } from './pofClient.js';

/** The decide family over a stubbed PofClient: routes and bodies, game-id validation, the bounded list. */

function tool(name: string): ToolDef {
  const t = DECIDE_TOOLS.find((x) => x.name === name);
  assert.ok(t, `tool ${name} not registered`);
  return t!;
}

test('pof_decide_add_round states the app\'s own limit of variants, in words and in the schema', () => {
  const src = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src/lib/decision-studio/studio.ts'), 'utf8');
  const max = Number(/export const VARIANTS_MAX = (\d+);/.exec(src)?.[1]);
  const t = tool('pof_decide_add_round');
  assert.equal((t.inputSchema as { properties: { variants: { maxItems: number } } }).properties.variants.maxItems, max);
  assert.equal(/1-(\d+) variants/.exec(t.description)?.[1], String(max));
});

interface Call { method: 'get' | 'post'; path: string; body?: unknown }

function mock(answer: (call: Call) => unknown = () => ({ ok: true })) {
  const calls: Call[] = [];
  const pof = {
    get: async (p: string) => { const c: Call = { method: 'get', path: p }; calls.push(c); return answer(c); },
    post: async (p: string, body: unknown) => { const c: Call = { method: 'post', path: p, body }; calls.push(c); return answer(c); },
  } as unknown as PofClient;
  return { pof, calls };
}

const STUDIO = {
  format: 'pof.studio/1', gameId: 'castra',
  explorations: [{
    id: 'ex-1', dimension: 'look.animation', question: 'Rig or sprites?', state: 'exploring',
    rounds: [
      { id: 'r-1', n: 1, by: 'agent', blind: false, direction: 'two takes', variants: [{ id: 'v-1', label: 'A', kind: 'spike', summary: 'Rig', verdict: 'keep', note: 'nice', files: ['A/index.html', 'A/app.js'] }] },
      { id: 'r-2', n: 2, by: 'council', blind: true, direction: 'images', councilRunId: 'run-1', variants: [{ id: 'v-2', label: 'A', kind: 'image', summary: 'Sprite', verdict: 'none' }] },
    ],
  }],
  requests: [{ id: 'rq-1', explorationId: 'ex-1', direction: 'Painterly', state: 'pending' }],
  councilRuns: [{ runId: 'run-2', explorationId: 'ex-1', direction: 'more', state: 'running' }],
};

test('every decide tool is in the decide group', () => {
  for (const t of DECIDE_TOOLS) assert.equal(groupOf(t.name), 'decide', t.name);
});

test('pof_decide_list reads the studio route and keeps the latest round only; explorationId gives every round', async () => {
  const { pof, calls } = mock(() => STUDIO);
  const out = await tool('pof_decide_list').handler({ gameId: 'castra', dimension: 'look.animation' }, pof) as Record<string, any>;
  assert.equal(calls[0].path, '/api/games/castra/studio?dimension=look.animation');
  assert.equal(out.explorations[0].rounds, 2);
  assert.equal(out.explorations[0].latestRound[0].n, 2);
  assert.equal(out.pendingRequests, 1);
  assert.equal(out.runningCouncilRuns[0].runId, 'run-2');
  const one = summarizeStudio(STUDIO, 'ex-1') as Record<string, any>;
  assert.equal(one.exploration.allRounds.length, 2);
  assert.equal(one.exploration.allRounds[0].variants[0].files, 2);
  assert.match(one.exploration.allRounds[0].variants[0].paths, /restart or update Poof/);
  const withPaths = structuredClone(STUDIO) as Record<string, any>;
  Object.assign(withPaths.explorations[0].rounds[0].variants[0], { body: 'Trade-offs', fileList: [{ path: 'C:/p/a.png', folder: 'Poof' }, { path: 'C:/p/b.png', folder: 'Poof', gone: true }] });
  const full = (summarizeStudio(withPaths, 'ex-1') as Record<string, any>).exploration.allRounds[0].variants[0];
  assert.equal(full.body, 'Trade-offs');
  assert.deepEqual(full.files, [{ path: 'C:/p/a.png', folder: "Poof's folder" }, { path: 'C:/p/b.png', folder: "Poof's folder", gone: 'the file is gone' }]);
  assert.equal((summarizeStudio(withPaths) as Record<string, any>).explorations[0].latestRound[0].variants[0].body, undefined, 'the overview stays short');
  assert.throws(() => summarizeStudio(STUDIO, 'ex-nope'), /no exploration/);
});

test('write tools post to their routes; a bad game id is refused before any call', async () => {
  const { pof, calls } = mock();
  await tool('pof_decide_open').handler({ gameId: 'castra', dimension: 'look.animation', question: 'Rig or sprites?' }, pof);
  await tool('pof_decide_add_round').handler({
    gameId: 'castra', explorationId: 'ex-1', direction: 'two takes', blind: true,
    variants: [{ kind: 'spike', summary: 'Rig', copyFrom: ['C:/games/castra/spikes/a'] }],
  }, pof);
  await tool('pof_decide_request_done').handler({ gameId: 'castra', id: 'rq-1', state: 'done', note: 'round 3' }, pof);
  assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), [
    'post /api/games/castra/studio/explorations',
    'post /api/games/castra/studio/explorations/ex-1/rounds',
    'post /api/games/castra/studio/requests',
  ]);
  assert.deepEqual(calls[1].body, { direction: 'two takes', variants: [{ kind: 'spike', summary: 'Rig', copyFrom: ['C:/games/castra/spikes/a'] }], by: 'agent', blind: true });
  assert.deepEqual(calls[2].body, { id: 'rq-1', state: 'done', note: 'round 3' });
  const { pof: p2, calls: c2 } = mock();
  await assert.rejects(tool('pof_decide_open').handler({ gameId: 'Bad Id', dimension: 'x', question: 'q' }, p2), /game id/);
  assert.equal(c2.length, 0);
});

test('pof_decide_add_round passes recommended through on a variant', async () => {
  const { pof, calls } = mock();
  await tool('pof_decide_add_round').handler({
    gameId: 'castra', explorationId: 'ex-1', direction: 'options',
    variants: [{ kind: 'text', summary: 'Siege', recommended: true }, { kind: 'text', summary: 'Raid' }],
  }, pof);
  assert.deepEqual((calls[0].body as Record<string, any>).variants[0], { kind: 'text', summary: 'Siege', recommended: true });
});

test('pof_decide_answers reads the answers route with since and counts what changed', async () => {
  const answers = { gameId: 'castra', since: '2026-12-18T10:00:00.000Z', next: '2026-12-18T11:00:00.000Z', answers: [
    { explorationId: 'ex-1', dimension: 'look.animation', state: 'picked', picked: { label: 'B', summary: 'Sprites' }, ownerNote: 'darker', pendingRequests: [] },
    { explorationId: 'ex-2', dimension: 'play.loop', state: 'exploring', pendingRequests: [{ id: 'rq-1', direction: 'more' }] },
  ] };
  const { pof, calls } = mock(() => answers);
  const out = await tool('pof_decide_answers').handler({ gameId: 'castra', since: '2026-12-18T10:00:00.000Z' }, pof) as Record<string, any>;
  assert.equal(calls[0].path, '/api/games/castra/studio/answers?since=2026-12-18T10%3A00%3A00.000Z');
  assert.equal(out.changed, 2);
  assert.equal(out.answers[0].ownerNote, 'darker');
  assert.match(out.note, /1 "more" request/);
  assert.match(out.note, /2026-12-18T11:00:00.000Z/);
  const { pof: p2, calls: c2 } = mock(() => ({ gameId: 'castra', answers: [] }));
  const none = await tool('pof_decide_answers').handler({ gameId: 'castra' }, p2) as Record<string, any>;
  assert.equal(c2[0].path, '/api/games/castra/studio/answers');
  assert.match(none.note, /Nothing changed/);
});

test('pof_decide_requests reads the one inbox and phrases only its requests', async () => {
  const { pof, calls } = mock(() => ({ items: [], studio: [
    { id: 'rq-1', kind: 'new-round', explorationId: 'ex-1', dimension: 'look.animation', question: 'Rig or sprites?', state: 'exploring', words: ['less fog'], asked: 'image' },
    { id: 'rq-2', kind: 'handoff', direction: 'Run the hand-off recipe.' },
    { id: 'rq-3', kind: 'note', explorationId: 'ex-1', state: 'picked', words: ['B but darker'] },
    { id: 'nt-4', kind: 'set-aside', explorationId: 'ex-2' },
  ] }));
  const out = await tool('pof_decide_requests').handler({ gameId: 'castra' }, pof) as Record<string, any>;
  assert.equal(calls[0].path, '/api/games/castra/status/inbox?state=pending');
  assert.equal(out.pending, 3);
  const [round, handoff, late] = out.requests;
  assert.match(round.said, /asked for a new round of image variants on "Rig or sprites\?" \(look\.animation\): "less fog"/);
  assert.match(round.todo, /pof_decide_add_round.*poof_inbox_ack \{ gameId: "castra", id: "rq-1"/);
  assert.match(handoff.said, /moved the game to production/);
  assert.match(handoff.todo, /^Run the hand-off recipe\. Then poof_inbox_ack/);
  assert.equal('ownerWords' in handoff, false, "Poof's words are never the owner's");
  assert.match(late.todo, /since been picked: add no round/);
  await assert.rejects(tool('pof_decide_requests').handler({ gameId: 'castra' }, mock(() => ({ items: [] })).pof), /restart or update Poof/);
});
