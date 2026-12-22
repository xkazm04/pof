import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import { SERVER_ENTRY } from './harness.js';

/**
 * A call may wait on Poof for hours (a drain). When the client cancels it, or goes away, the wait must end with it:
 * otherwise every closed session leaves a server process behind until its longest call would have timed out.
 */

const HOLD_MS = 8_000;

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
  say({ id: 2, method: 'tools/call', params: { name: 'pof_drain_gates', arguments: { catalogId: 'items' } } });
  await reached;
  return {
    child, say, exited, released,
    end: async () => { child.kill(); poof.closeAllConnections(); await new Promise((r) => poof.close(r)); },
  };
}

const within = async (p: Promise<unknown>) => {
  let t: NodeJS.Timeout | undefined;
  const late = new Promise<string>((r) => { t = setTimeout(() => r('still waiting'), HOLD_MS); });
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
