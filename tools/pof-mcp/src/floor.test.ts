import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { backendReachable, connectMcp, testOrigin, ORIGIN } from './harness.js';

/** The floor under these tests. Nothing here can start or reach anything even if it failed: no such folder, no such host. */

test('a paid program may not be started', () => {
  for (const name of ['claude', 'codex', 'grok', 'UnrealEditor', 'Unity', 'godot', 'blender']) {
    assert.throws(() => spawn(`C:/no-such-folder-for-the-floor/${name}.exe`), /A test may not start/);
  }
});

test('a host off this machine may not be called, nor the running Poof', () => {
  assert.throws(() => http.get('http://192.0.2.1/x'), /may not call 192\.0\.2\.1:80/);
  if (!ORIGIN) assert.throws(() => http.get('http://127.0.0.1:3001/api/games'), /where the running Poof answers/);
});

test('without a stated address the harness refuses, rather than take the running Poof', async (t) => {
  if (ORIGIN) return t.skip('POF_APP_ORIGIN is set for this run');
  assert.throws(() => testOrigin(), /needs an explicit Poof address/);
  await assert.rejects(connectMcp(), /needs an explicit Poof address/);
  assert.equal(await backendReachable(), false);
});
