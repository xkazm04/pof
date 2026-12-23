import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { spawn } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import { SERVER_ENTRY } from './harness.js';

/**
 * A call may wait on Poof for minutes (a question a route is slow to answer). When the client cancels it, or goes away, the wait must end with it:
 * otherwise every closed session leaves a server process behind until its longest call would have timed out.
 */

const HOLD_MS = 8_000;

test('a call runs on the oldest Node the package allows', async () => {
  const { engines } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { engines: { node: string } };
  assert.equal(engines.node, '>=18', 'this test takes away what Node 18 lacks: change both together');
  const older = 'data:text/javascript,delete AbortSignal.any; delete URLSearchParams.prototype.size;';
  const paths: string[] = [];
  const poof = http.createServer((req, res) => { paths.push(req.url ?? ''); res.end(JSON.stringify({ success: true, data: { runs: [{ id: 'cr-1', state: 'done' }] } })); });
  await new Promise<void>((r) => poof.listen(0, '127.0.0.1', r));
  const child = spawn(process.execPath, ['--import', older, SERVER_ENTRY], {
    env: { ...process.env, POF_APP_ORIGIN: `http://127.0.0.1:${(poof.address() as AddressInfo).port}` }, stdio: ['pipe', 'pipe', 'ignore'],
  });
  try {
    let out = '';
    const answered = new Promise<void>((r) => child.stdout.on('data', (c) => { out += c; if (out.includes('"id":2')) r(); }));
    const say = (m: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
    say({ id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    say({ method: 'notifications/initialized' });
    say({ id: 2, method: 'tools/call', params: { name: 'pof_council_runs', arguments: { origin: 'mcp', limit: 3 } } });
    assert.equal(await within(answered, 40_000), 'ended'); // a cold start, not a hold: slow on a busy machine
    assert.doesNotMatch(out, /"isError":true/, out);
    assert.deepEqual(paths, ['/api/council/runs?origin=mcp&limit=3'], 'the filter reached the route');
  } finally {
    child.kill();
    poof.closeAllConnections();
    await new Promise((r) => poof.close(r));
  }
});

/** A Poof that never answers, and a server process with one call waiting on it. */
async function waitingCall() {
  let asked!: () => void;
  let dropped!: () => void;
  const reached = new Promise<void>((r) => { asked = r; });
  const released = new Promise<void>((r) => { dropped = r; });
  const poof = http.createServer((req) => { req.socket.on('close', dropped); asked(); });
  await new Promise<void>((r) => poof.listen(0, '127.0.0.1', r));
  const child = spawn(process.execPath, [SERVER_ENTRY], {
    env: { ...process.env, POF_APP_ORIGIN: `http://127.0.0.1:${(poof.address() as AddressInfo).port}` }, stdio: ['pipe', 'pipe', 'ignore'],
  });
  const exited = new Promise<number | null>((r) => child.on('exit', r));
  child.stdout.resume();
  const say = (m: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
  say({ id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  say({ method: 'notifications/initialized' });
  say({ id: 2, method: 'tools/call', params: { name: 'pof_council_get', arguments: { runId: 'cr-1' } } });
  await reached;
  return {
    child, say, exited, released,
    end: async () => { child.kill(); poof.closeAllConnections(); await new Promise((r) => poof.close(r)); },
  };
}

const within = async (p: Promise<unknown>, ms = HOLD_MS) => {
  let t: NodeJS.Timeout | undefined;
  const late = new Promise<string>((r) => { t = setTimeout(() => r('still waiting'), ms); });
  const first = await Promise.race([p.then(() => 'ended'), late]);
  clearTimeout(t);
  return first;
};

test('the server process ends when its client goes away, even with a call waiting', async () => {
  const s = await waitingCall();
  try {
    s.child.stdin.end();
    assert.equal(await within(s.exited), 'ended');
  } finally {
    await s.end();
  }
});

test('a call the client cancels lets go of Poof, and the server stays up', async () => {
  const s = await waitingCall();
  try {
    s.say({ method: 'notifications/cancelled', params: { requestId: 2, reason: 'the user stopped it' } });
    assert.equal(await within(s.released), 'ended');
    assert.equal(s.child.exitCode, null);
  } finally {
    await s.end();
  }
});
