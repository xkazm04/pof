/**
 * A thought worked by the owner's OWN session (`worker: session`): walked end to end through the real route handlers,
 * store and inbox against a real temporary git repository. The runner is watched and never reached; `cli-service` is
 * replaced so no session could start even by a mistake.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const runner = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock('@/lib/claude-terminal/cli-service', () => ({
  startExecution: () => { throw new Error('a test never starts a session'); },
  abortExecution: () => false,
  getExecution: () => undefined,
}));
vi.mock('@/lib/dispatch/runner', () => ({
  startThought: () => { runner.calls.push('start'); return { ok: false, error: 'not run' }; },
  continueThought: () => { runner.calls.push('continue'); return { ok: false, error: 'not run' }; },
  stopThought: async () => { runner.calls.push('stop'); return { ok: true, data: { stopped: false } }; },
}));

import { POST as createPOST } from '@/app/api/games/[gameId]/thoughts/route';
import { GET as thoughtGET } from '@/app/api/games/[gameId]/thoughts/[id]/route';
import { POST as reviewPOST } from '@/app/api/games/[gameId]/thoughts/[id]/review/route';
import { POST as resumePOST } from '@/app/api/games/[gameId]/thoughts/[id]/resume/route';
import { POST as cancelPOST } from '@/app/api/games/[gameId]/thoughts/[id]/cancel/route';
import { GET as fileGET } from '@/app/api/games/[gameId]/thoughts/[id]/file/route';
import { POST as writePOST } from '@/app/api/games/[gameId]/status/write/route';
import { GET as inboxGET } from '@/app/api/games/[gameId]/status/inbox/route';
import { POST as ackPOST } from '@/app/api/games/[gameId]/status/inbox/ack/route';
import { getRunState, getThought } from '@/lib/dispatch/thoughtStore';
import { commandsMark } from '@/lib/dispatch/gateCommands';
import { pofGameDir } from '@/lib/floor/read/places';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gate';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { mintGateToken } from '@/lib/voice/gate';
import { makeRepos, type Repos } from './dispatchFixture';

const GAME = 'gtai';
const BROWSER = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' };
const gated = () => ({ ...BROWSER, [STATUS_GATE_HEADER]: mintGateToken().token });
const ctx = (id?: string) => ({ params: Promise.resolve(id ? { gameId: GAME, id } : { gameId: GAME }) }) as never;
const req = (url: string, body?: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`http://localhost/api/games/${GAME}${url}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', host: 'localhost:3007', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
type Env = { success: boolean; data?: Record<string, any>; error?: string }; // eslint-disable-line @typescript-eslint/no-explicit-any
const json = async (r: Response) => (await r.json()) as Env;

const write = async (body: Record<string, unknown>) => {
  const r = await writePOST(req('/status/write', body), ctx());
  return { status: r.status, ...(await json(r)) };
};
const pending = async () => (await json(await inboxGET(req('/status/inbox?state=pending'), ctx()))).data!.items as { id: string; kind: string; payload: Record<string, string> }[];
/** The one pending item of a thought. */
const itemOf = async (id: string) => {
  const items = (await pending()).filter((i) => i.payload.thoughtId === id);
  expect(items).toHaveLength(1);
  expect(items[0].kind).toBe('thought');
  return items[0];
};
const ack = async (itemId: string, state = 'applied', note = 'read') => (await ackPOST(req('/status/inbox/ack', { id: itemId, state, note }), ctx())).status;
const brief = async (id: string) => (await json(await thoughtGET(req(`/thoughts/${id}`), ctx(id)))).data!.brief as string;
/** What the Hall sends back with a click that leads to the recipe's commands. */
const seen = (id: string) => ({ commandsSeen: commandsMark(getRunState(GAME, id)?.recipe?.apply.gates ?? []) });
const review = async (id: string, body: { action: string } & Record<string, unknown>) =>
  json(await reviewPOST(req(`/thoughts/${id}/review`, body.action === 'approve' ? { ...body, ...seen(id) } : body, gated()), ctx(id)));
const send = async (text: string) => (await json(await createPOST(req('/thoughts', { kind: 'quest', text }, gated()), ctx()))).data!;

const outline = [{ id: 'outline', label: 'Outline', type: 'text', text: 'three beats' }];
const build = [{ id: 'quest-file', label: 'Quest file', type: 'file', files: ['quest.txt'] }];
const RECIPE = {
  format: 'pof.recipe/1', kind: 'quest', title: 'A quest', room: 'story',
  parts: [
    { id: 'outline', title: 'Outline', gate: 'auto', produces: [{ id: 'outline', label: 'Outline', type: 'text' }] },
    { id: 'build', title: 'Build', gate: 'review', produces: [{ id: 'quest-file', label: 'Quest file', type: 'file' }] },
  ],
  apply: { gates: ['npm test'] },
};

let repos: Repos;
const before = { root: process.env.POF_GAME_ROOT_GTAI, token: process.env.POF_OPERATOR_TOKEN };

beforeAll(() => {
  delete process.env.POF_OPERATOR_TOKEN;
  repos = makeRepos();
  fs.mkdirSync(path.join(repos.game, 'poof', 'recipes'), { recursive: true });
  fs.writeFileSync(path.join(repos.game, 'poof', 'recipes', 'quest.json'), JSON.stringify(RECIPE));
  process.env.POF_GAME_ROOT_GTAI = repos.game;
});
afterAll(() => {
  repos.restore();
  for (const [k, v] of [['POF_GAME_ROOT_GTAI', before.root], ['POF_OPERATOR_TOKEN', before.token]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

const commit = (name: string) => {
  fs.writeFileSync(path.join(repos.game, name), name);
  repos.git(repos.game, 'add', name);
  repos.git(repos.game, 'commit', '-q', '-m', name);
  return repos.git(repos.game, 'rev-parse', 'HEAD').trim();
};

describe("a thought worked by the owner's own session", () => {
  it('goes from the click to done, and Poof never runs it', async () => {
    const sent = await send('A heist on the lantern market');
    expect(sent).not.toHaveProperty('runner');
    const id = sent.thought.id as string;
    expect(sent.thought).toMatchObject({ worker: 'session', state: 'running' });
    expect(sent.thought).not.toHaveProperty('branch');

    const first = await itemOf(id);
    expect(first.payload).toMatchObject({ event: 'sent' });
    const full = await brief(id);
    for (const s of ['A heist on the lantern market', 'Part 0: Outline', 'submitPart', repos.game]) expect(full).toContain(s);
    for (const s of ['worktree', 'fence', 'turns for this part']) expect(full).not.toContain(s);
    expect(await ack(first.id)).toBe(200);
    expect(getThought(GAME, id)?.state).toBe('running');

    // An auto part goes straight on, with the next part's brief in the answer.
    const auto = await write({ op: 'submitPart', thoughtId: id, partIndex: 0, items: outline });
    expect(auto.data).toMatchObject({ next: 'continue', thought: { partIndex: 1 } });
    expect(auto.data!.brief).toContain('Part 1: Build');
    expect((await write({ op: 'submitPart', thoughtId: id, partIndex: 1, items: build })).data).toMatchObject({ next: 'wait' });
    expect(await brief(id)).toContain('waits for the owner\'s review');

    const back = await review(id, { action: 'send-back', partIndex: 1, note: 'Make the fence an old friend' });
    expect(back.data).toMatchObject({ next: 'continue' });
    expect(back.data).not.toHaveProperty('runner');
    expect((await itemOf(id)).payload).toMatchObject({ event: 'sent-back', note: 'Make the fence an old friend' });
    expect(await brief(id)).toContain('Make the fence an old friend');

    expect((await write({ op: 'submitPart', thoughtId: id, partIndex: 1, items: build })).status).toBe(200);
    expect((await write({ op: 'finishThought', thoughtId: id, commit: 'abcdef1' })).status).toBe(409); // not approved yet
    expect((await review(id, { action: 'approve', partIndex: 1 })).data).toMatchObject({ next: 'apply', thought: { state: 'applying' } });
    expect((await itemOf(id)).payload).toMatchObject({ event: 'finish' });
    expect(await brief(id)).toContain('finishThought');
    expect(await brief(id)).toContain('`npm test`');

    const checks = [{ command: 'npm test', passed: true }];
    const sha = commit('quest.txt');
    const noCheck = await write({ op: 'finishThought', thoughtId: id, commit: sha });
    expect([noCheck.status, noCheck.error]).toEqual([400, expect.stringContaining('npm test')]);
    process.env.GIT_COMMITTER_DATE = '2020-01-01T00:00:00Z';
    const old = commit('old.txt');
    delete process.env.GIT_COMMITTER_DATE;
    const stale = await write({ op: 'finishThought', thoughtId: id, commit: old, checks });
    expect([stale.status, stale.error]).toEqual([409, expect.stringContaining('older than this thought')]);
    const unknown = await write({ op: 'finishThought', thoughtId: id, commit: 'deadbeef', checks });
    expect([unknown.status, unknown.error]).toEqual([409, expect.stringContaining('no commit deadbeef')]);
    expect((await write({ op: 'finishThought', thoughtId: id, checks })).status).toBe(409);
    repos.git(repos.game, 'checkout', '-q', '-b', 'side');
    const elsewhere = commit('side.txt');
    repos.git(repos.game, 'checkout', '-q', 'main');
    const offBranch = await write({ op: 'finishThought', thoughtId: id, commit: elsewhere, checks });
    expect([offBranch.status, offBranch.error]).toEqual([409, expect.stringContaining('not reachable from HEAD')]);
    expect(getThought(GAME, id)?.state).toBe('applying');

    const done = await write({ op: 'finishThought', thoughtId: id, commit: sha.slice(0, 10), checks });
    expect(done.data).toMatchObject({ thought: { state: 'done' } });
    const db = getStatusDb();
    const line = db.prepare(`SELECT what FROM gs_history WHERE game_id = ? AND kind = 'thought-ended' ORDER BY id DESC LIMIT 1`).get(GAME) as { what: string };
    expect(line.what).toContain(sha.slice(0, 12));
    expect(line.what).toContain('as the session reported them, not run by Poof');
    expect(db.prepare('SELECT count(*) AS n FROM gs_evidence WHERE game_id = ?').get(GAME)).toEqual({ n: 0 });
    expect(runner.calls).toEqual([]);
  });

  it('a failed check stops it; the owner can send the part back; resume and cancel only tell the session', async () => {
    const id = (await send('A second heist')).thought.id as string;
    await write({ op: 'submitPart', thoughtId: id, partIndex: 0, items: outline });
    await write({ op: 'submitPart', thoughtId: id, partIndex: 1, items: build });
    await review(id, { action: 'approve', partIndex: 1 });
    const red = await write({ op: 'finishThought', thoughtId: id, checks: [{ command: 'npm test', passed: false, output: '1 test failed' }] });
    expect(red.data).toMatchObject({ thought: { state: 'stuck' } });
    expect(red.data!.thought.reason).toContain('1 test failed');

    const unseen = await resumePOST(req(`/thoughts/${id}/resume`, {}, gated()), ctx(id));
    expect([unseen.status, (await json(unseen)).error]).toEqual([409, expect.stringContaining('Nothing was run')]);
    expect(getThought(GAME, id)?.state).toBe('stuck');

    const resumed = await json(await resumePOST(req(`/thoughts/${id}/resume`, seen(id), gated()), ctx(id)));
    expect(resumed.data).toMatchObject({ thought: { state: 'applying' } });
    expect((await itemOf(id)).payload).toMatchObject({ event: 'resumed' });

    await write({ op: 'finishThought', thoughtId: id, checks: [{ command: 'npm test', passed: false }] });
    expect((await review(id, { action: 'send-back', partIndex: 1, note: 'Fix the test' })).data).toMatchObject({ thought: { state: 'running' } });
    expect(await brief(id)).toContain('Make the failed check pass');

    // A `failed` ack is the only ack that changes a thought.
    expect(await ack((await itemOf(id)).id, 'failed', 'the editor will not open')).toBe(200);
    expect(getThought(GAME, id)).toMatchObject({ state: 'stuck', reason: expect.stringContaining('the editor will not open') });

    const cancelled = await json(await cancelPOST(req(`/thoughts/${id}/cancel`, {}, gated()), ctx(id)));
    expect(cancelled.data).toMatchObject({ thought: { state: 'cancelled' } });
    expect((await itemOf(id)).payload).toMatchObject({ event: 'cancelled' });
    expect(await brief(id)).toContain('Stop working on it');
    expect(runner.calls).toEqual([]);
  });

  it('Resume tells the session again once it has read everything, and not before', async () => {
    const id = (await send('A heist nobody finished')).thought.id as string;
    const resume = async () => {
      const r = await resumePOST(req(`/thoughts/${id}/resume`, {}, gated()), ctx(id));
      return { status: r.status, ...(await json(r)) };
    };
    const early = await resume();
    expect([early.status, early.error]).toEqual([409, 'your session has not read the last message yet']);

    await ack((await itemOf(id)).id);
    const again = await resume();
    expect(again.data).toMatchObject({ thought: { state: 'running' } });
    expect((await itemOf(id)).payload).toMatchObject({ event: 'resumed', applied: expect.stringContaining('Told your session again: ') });
    const line = getStatusDb().prepare('SELECT what FROM gs_history WHERE game_id = ? ORDER BY id DESC LIMIT 1').get(GAME) as { what: string };
    expect(line.what).toContain('Told your session again: ');
    expect(runner.calls).toEqual([]);
  });

  it('an agent without the page token can neither create nor review', async () => {
    const id = (await send('A third heist')).thought.id as string;
    const agent = { 'x-operator-token': 'anything' };
    expect((await createPOST(req('/thoughts', { kind: 'quest', text: 'mine' }, agent), ctx())).status).toBe(403);
    expect((await reviewPOST(req(`/thoughts/${id}/review`, { action: 'approve', partIndex: 0 }, agent), ctx(id))).status).toBe(403);
  });

  it("shows a concept picture from Poof's folder, where the brief tells the session to keep it", async () => {
    const id = (await send('A fourth heist')).thought.id as string;
    const dir = path.join(pofGameDir(GAME), 'concepts');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'session-thought.png'), 'png');
    expect((await fileGET(req(`/thoughts/${id}/file?path=concepts/session-thought.png`), ctx(id))).status).toBe(200);
    expect(await brief(id)).toContain(pofGameDir(GAME));
  });

  it('a part whose picture or sound the owner could not be shown is refused, and goes in once the files are there', async () => {
    const id = (await send('A heist in pictures')).thought.id as string;
    const variants = [{ id: 'a', label: 'By night', image: { path: 'art/heist-a.png' } }, { id: 'b', label: 'By day', image: { path: 'art/heist-b.png' } }];
    const submit = (item: Record<string, unknown>) => write({ op: 'submitPart', thoughtId: id, partIndex: 0, items: [{ id: 'outline', label: 'Outline', type: 'text', ...item }] });
    const missing = await submit({ text: 'see the pictures', audio: 'C:/elsewhere/line.wav', variants });
    expect(missing.status).toBe(400);
    for (const s of ['outline/a: no file art/heist-a.png', 'outline/b: no file art/heist-b.png', 'outline: path must be relative', repos.game, 'Nothing was handed in']) expect(missing.error).toContain(s);
    expect((await submit({})).error).toContain('outline holds nothing');
    expect(getThought(GAME, id)).toMatchObject({ partIndex: 0, state: 'running', parts: [{ items: [] }, {}] });

    for (const n of ['a.png', 'b.png', 'line.wav']) {
      fs.mkdirSync(path.join(repos.game, 'art'), { recursive: true });
      fs.writeFileSync(path.join(repos.game, 'art', `heist-${n}`), n);
    }
    const there = await submit({ audio: 'art/heist-line.wav', variants });
    expect(there.data).toMatchObject({ next: 'continue' });
  });

  it('a game folder that is no git repository finishes without a commit', async () => {
    const plain = path.join(repos.root, 'plain');
    fs.cpSync(path.join(repos.game, 'poof'), path.join(plain, 'poof'), { recursive: true });
    process.env.POF_GAME_ROOT_GTAI = plain;
    try {
      const id = (await send('A heist without git')).thought.id as string;
      await write({ op: 'submitPart', thoughtId: id, partIndex: 0, items: outline });
      await write({ op: 'submitPart', thoughtId: id, partIndex: 1, items: build });
      await review(id, { action: 'approve', partIndex: 1 });
      const checks = [{ command: 'npm test', passed: true }];
      expect((await write({ op: 'finishThought', thoughtId: id, commit: 'abcdef1', checks })).status).toBe(409);
      expect((await write({ op: 'finishThought', thoughtId: id, checks })).data).toMatchObject({ thought: { state: 'done' } });
      const line = getStatusDb().prepare(`SELECT what FROM gs_history WHERE game_id = ? AND kind = 'thought-ended' ORDER BY id DESC LIMIT 1`).get(GAME) as { what: string };
      expect(line.what).toContain('No commit could be named.');
    } finally {
      process.env.POF_GAME_ROOT_GTAI = repos.game;
    }
  });
});
