import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { AddressInfo } from 'node:net';

/**
 * The UserPromptSubmit hook, run as Claude Code runs it: a child `node` process with the hook JSON on stdin, against
 * a tiny local HTTP stub of the inbox route. Cases: no game, no items, items (with the operator token), the gameId
 * found upward from `cwd`, Poof unreachable, and Poof hanging past the 1.5 s timeout. Every case must exit 0.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** <repo>/tools/pof-mcp/{src,dist}/… → <repo>/tools/pof-mcp/hooks. */
const HOOK = path.resolve(HERE, '..', 'hooks', 'poof-inbox-hook.mjs');

interface Run { code: number | null; stdout: string; stderr: string; ms: number }

function cleanEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of ['POOF_GAME_ID', 'POOF_APP_ORIGIN', 'POF_APP_ORIGIN', 'POF_OPERATOR_TOKEN', 'CLAUDE_PROJECT_DIR']) delete env[k];
  return { ...env, ...extra };
}

function runHook(stdin: unknown, env: Record<string, string>, cwd: string): Promise<Run> {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [HOOK], { cwd, env: cleanEnv(env), stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => { stdout += c; });
    child.stderr.on('data', (c) => { stderr += c; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr, ms: Date.now() - t0 }));
    child.stdin.end(JSON.stringify(stdin));
  });
}

interface Seen { url?: string; token?: string | string[] }

async function stub(reply: (seen: Seen) => { status: number; body?: unknown } | 'hang'): Promise<{ origin: string; seen: Seen[]; close: () => Promise<void> }> {
  const seen: Seen[] = [];
  const sockets = new Set<import('node:net').Socket>();
  const server = http.createServer((req, res) => {
    const s: Seen = { url: req.url, token: req.headers['x-operator-token'] };
    seen.push(s);
    const r = reply(s);
    if (r === 'hang') return; // never answers
    res.writeHead(r.status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(r.body));
  });
  server.on('connection', (sock) => { sockets.add(sock); sock.on('close', () => sockets.delete(sock)); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    seen,
    close: () => new Promise<void>((r) => { for (const s of sockets) s.destroy(); server.close(() => r()); }),
  };
}

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'poof-hook-'));
}

const ITEM = {
  id: 'ib-1', gameId: 'demo', createdAt: '2026-12-17T09:00:00.000Z', kind: 'answer', dimension: 'vision.pitch',
  payload: { value: 'Neon heists', applied: 'Answered: Neon heists', from: 'asked', to: 'confirmed' }, state: 'pending', expiresAt: '2026-12-24T09:00:00.000Z',
};

function contextOf(r: Run): string {
  const out = JSON.parse(r.stdout) as { hookSpecificOutput: { hookEventName: string; additionalContext: string } };
  assert.equal(out.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  return out.hookSpecificOutput.additionalContext;
}

test('the hook script exists where the README says', () => {
  assert.ok(fs.existsSync(HOOK), `no hook at ${HOOK}`);
});

test('no pof.game.json and no POOF_GAME_ID: prints nothing, exits 0, calls nobody', async () => {
  const s = await stub(() => ({ status: 200, body: { success: true, data: { items: [ITEM] } } }));
  const dir = tmpDir();
  try {
    const r = await runHook({ hook_event_name: 'UserPromptSubmit', cwd: dir, prompt: 'hi' }, { POOF_APP_ORIGIN: s.origin }, dir);
    assert.equal(r.code, 0);
    assert.equal(r.stdout, '');
    assert.equal(s.seen.length, 0);
  } finally {
    await s.close();
  }
});

test('no pending items: prints nothing and exits 0', async () => {
  const s = await stub(() => ({ status: 200, body: { success: true, data: { items: [] } } }));
  const dir = tmpDir();
  try {
    const r = await runHook({ cwd: dir, prompt: 'hi' }, { POOF_GAME_ID: 'demo', POOF_APP_ORIGIN: s.origin }, dir);
    assert.equal(r.code, 0);
    assert.equal(r.stdout, '');
    assert.deepEqual(s.seen.map((x) => x.url).sort(), ['/api/games/demo/status/inbox?state=pending', '/api/games/demo/studio/requests']);
  } finally {
    await s.close();
  }
});

test('pending items: lists them, tells the agent to process and ack, sends the operator token', async () => {
  const s = await stub(() => ({ status: 200, body: { success: true, data: { items: [ITEM, { ...ITEM, id: 'ib-2', kind: 'decide-for-me', dimension: undefined, problemId: 'p-build', payload: { applied: 'Asked Claude Code to decide' } }] } } }));
  const dir = tmpDir();
  try {
    const r = await runHook({ cwd: dir }, { POOF_GAME_ID: 'demo', POF_APP_ORIGIN: s.origin, POF_OPERATOR_TOKEN: 'sekret' }, dir);
    assert.equal(r.code, 0);
    const ctx = contextOf(r);
    assert.match(ctx, /made 2 click\(s\) on the Floor Plan for game "demo"/);
    assert.match(ctx, /call poof_inbox \{ gameId: "demo" \}/);
    assert.match(ctx, /poof_inbox_ack/);
    assert.ok(ctx.includes(`Without the poof_* tools, use HTTP: GET ${s.origin}/api/games/demo/status/inbox?state=pending, then POST ${s.origin}/api/games/demo/status/inbox/ack`), 'names the HTTP fallback at the real origin');
    assert.match(ctx, /never acks/);
    assert.match(ctx, /- id ib-1 · answer on decision vision\.pitch · Answered: Neon heists/);
    assert.match(ctx, /- id ib-2 · decide-for-me on problem p-build · Asked Claude Code to decide/);
    assert.ok(ctx.length < 10000, 'Claude Code caps context at 10,000 characters');
    assert.equal(s.seen[0].token, 'sekret');
    assert.equal(s.seen.length, 2, 'two reads, never an ack');
  } finally {
    await s.close();
  }
});

test('the gameId is found in pof.game.json searching upward from stdin cwd', async () => {
  const s = await stub(() => ({ status: 200, body: { success: true, data: { items: [ITEM] } } }));
  const root = tmpDir();
  const deep = path.join(root, 'src', 'scenes');
  fs.mkdirSync(deep, { recursive: true });
  fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: 'found-game', title: 'T', framework: 'f', engine: { kind: 'godot' } }));
  const elsewhere = tmpDir();
  try {
    const r = await runHook({ cwd: deep }, { POOF_APP_ORIGIN: s.origin }, elsewhere);
    assert.equal(r.code, 0);
    assert.ok(s.seen.some((x) => x.url === '/api/games/found-game/status/inbox?state=pending'));
    assert.match(contextOf(r), /game "found-game"/);
  } finally {
    await s.close();
  }
});

test('Poof unreachable: one line of context, exit 0', async () => {
  const s = await stub(() => ({ status: 200, body: {} }));
  const origin = s.origin;
  await s.close(); // the port is now closed
  const dir = tmpDir();
  const r = await runHook({ cwd: dir }, { POOF_GAME_ID: 'demo', POOF_APP_ORIGIN: origin }, dir);
  assert.equal(r.code, 0);
  const ctx = contextOf(r);
  assert.match(ctx, new RegExp(`^Poof is not reachable at ${origin.replace(/\./g, '\\.')}`));
  assert.equal(ctx.split('\n').length, 1);
});

test('Poof hanging: gives up after the 1.5 s timeout with one line, exit 0', async () => {
  const s = await stub(() => 'hang');
  const dir = tmpDir();
  try {
    const r = await runHook({ cwd: dir }, { POOF_GAME_ID: 'demo', POOF_APP_ORIGIN: s.origin }, dir);
    assert.equal(r.code, 0);
    assert.match(contextOf(r), /no answer in 1500 ms/);
    assert.ok(r.ms < 6000, `took ${r.ms} ms`);
  } finally {
    await s.close();
  }
});

test('Poof refusing the read (401): one line naming the refusal, exit 0', async () => {
  const s = await stub(() => ({ status: 401, body: { success: false, error: 'Unauthorized: a valid operator token is required for this endpoint' } }));
  const dir = tmpDir();
  try {
    const r = await runHook({ cwd: dir }, { POOF_GAME_ID: 'demo', POOF_APP_ORIGIN: s.origin }, dir);
    assert.equal(r.code, 0);
    assert.match(contextOf(r), /refused the inbox and Studio requests read for "demo" \(HTTP 401: Unauthorized/);
  } finally {
    await s.close();
  }
});

test('garbage on stdin still exits 0', async () => {
  const dir = tmpDir();
  const r = await new Promise<Run>((resolve, reject) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [HOOK], { cwd: dir, env: cleanEnv({}), stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    child.stdout.on('data', (c) => { stdout += c; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr: '', ms: Date.now() - t0 }));
    child.stdin.end('not json');
  });
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});

/** The hook imported, with its fetch replaced: what each of the two reads answers is chosen per test. */
type Reply = unknown[] | 'down';
async function inject(inbox: Reply, requests: Reply): Promise<{ ctx: string; urls: string[]; together: boolean }> {
  const { runHook: run } = (await import(pathToFileURL(HOOK).href)) as { runHook: (input: unknown, env: object, fetchImpl: unknown) => Promise<string> };
  const urls: string[] = [];
  let started = 0;
  let together = true;
  const fetchImpl = async (url: string) => {
    urls.push(url);
    started++;
    await new Promise((r) => setImmediate(r));
    together &&= started === 2;
    const isInbox = url.includes('/status/inbox');
    const reply = isInbox ? inbox : requests;
    if (reply === 'down') throw new Error('socket hang up');
    return { status: 200, json: async () => ({ success: true, data: isInbox ? { items: reply } : { requests: reply } }) };
  };
  const ctx = await run({}, { POOF_GAME_ID: 'demo' }, fetchImpl);
  return { ctx, urls, together };
}

const REQUEST = { id: 'rq-1', explorationId: 'ex-1', direction: 'Make it darker,\nwith less fog', state: 'pending', createdAt: '2026-12-17T09:00:00.000Z' };

test('both reads are made at the same time, and nothing waiting prints nothing', async () => {
  const r = await inject([], []);
  assert.equal(r.ctx, '');
  assert.equal(r.urls.length, 2);
  assert.ok(r.together);
});

test('only requests: the count, each direction in one line, and the tools', async () => {
  const { ctx } = await inject([], [REQUEST, { ...REQUEST, id: 'rq-2', direction: 'x'.repeat(5000) }]);
  assert.match(ctx, /^Poof: 2 Studio request\(s\)/);
  assert.match(ctx, /- request rq-1 · question ex-1 · Make it darker, with less fog/);
  for (const tool of ['pof_decide_requests', 'pof_decide_list', 'pof_decide_add_round', 'pof_decide_request_done']) assert.ok(ctx.includes(tool), tool);
  assert.doesNotMatch(ctx, /click/);
  assert.ok(ctx.length < 2000, 'a long direction is cut');
});

test('only inbox: the clicks with the owner note, and no word of requests', async () => {
  const { ctx } = await inject([{ ...ITEM, payload: { applied: 'Picked A', note: 'but\ndarker' } }], []);
  assert.match(ctx, /· Picked A · owner's note: but darker · at /);
  assert.doesNotMatch(ctx, /Studio request/);
});

test('both: clicks first, then requests, under the limit', async () => {
  const items = Array.from({ length: 80 }, (_, i) => ({ ...ITEM, id: `ib-${i}`, payload: { applied: 'y'.repeat(400), note: 'z'.repeat(400) } }));
  const requests = Array.from({ length: 30 }, (_, i) => ({ ...REQUEST, id: `rq-${i}`, direction: 'x'.repeat(400) }));
  const { ctx } = await inject(items, requests);
  assert.ok(ctx.indexOf('80 click(s)') < ctx.indexOf('30 Studio request(s)'));
  assert.match(ctx, /…and 20 more \(pof_decide_requests/);
  assert.ok(ctx.length < 10000, `${ctx.length} characters`);
});

test('one read failing never hides the other', async () => {
  const noRequests = await inject([ITEM], 'down');
  assert.match(noRequests.ctx, /- id ib-1/);
  assert.match(noRequests.ctx, /the owner's Studio requests for "demo" were not checked/);
  const noInbox = await inject('down', [REQUEST]);
  assert.match(noInbox.ctx, /- request rq-1/);
  assert.match(noInbox.ctx, /the owner's Floor Plan clicks for "demo" were not checked/);
  const neither = await inject('down', 'down');
  assert.equal(neither.ctx.split('\n').length, 1);
  assert.match(neither.ctx, /clicks and the owner's Studio requests/);
});

test('a thought click names the thought and the call that reads it', async () => {
  const mod = await import(pathToFileURL(HOOK).href);
  const text = mod.contextFor('demo', [{ id: 'ib-1', kind: 'thought', createdAt: 'now', payload: { thoughtId: 't-0123abcd', event: 'sent', applied: 'Sent a thought to your session: a heist' } }]);
  assert.match(text, /thought on thought t-0123abcd/);
  assert.match(text, /poof_status_get \{ gameId: "demo", thought: "<thought id>" \}/);
  assert.doesNotMatch(text, /more \(poof_inbox/);
});
