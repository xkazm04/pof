import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOLS } from './tools/index.js';
import { DEFAULT_CALL_MS, type CallOptions, type PofClient } from './pofClient.js';

/**
 * A tool must wait longer than the route behind it may run. The three routes below run past the client's default
 * deadline by their own server limits; a shorter wait reports a failure for work that is still going.
 */

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

async function deadlineOf(name: string, args: Record<string, unknown>): Promise<number> {
  const seen: number[] = [];
  const note = async (o?: CallOptions) => { seen.push(o?.timeoutMs ?? DEFAULT_CALL_MS); return {}; };
  const pof = { get: (_p: string, o?: CallOptions) => note(o), post: (_p: string, _b: unknown, o?: CallOptions) => note(o) } as unknown as PofClient;
  await TOOLS.find((t) => t.name === name)!.handler(args, pof);
  return seen[0];
}

test('a preflight outwaits the longest check the route runs', async () => {
  const src = fs.readFileSync(path.join(REPO, 'src/app/api/packaging/preflight/route.ts'), 'utf8');
  const minutes = [...src.matchAll(/_TIMEOUT_MS = (\d+) \* 60 \* 1000/g)].map((m) => Number(m[1]));
  assert.ok(minutes.length >= 2, 'the preflight route no longer states its limits in minutes');
  const waits = await deadlineOf('pof_package_preflight', { projectPath: 'C:/G', projectName: 'G', ueVersion: '5.7' });
  assert.ok(waits > Math.max(...minutes) * 60_000, `waits ${waits} ms, the route may take ${Math.max(...minutes)} min`);
});

test('a compile outwaits the seconds it asked the editor for', async () => {
  assert.ok(await deadlineOf('pof_ue_compile', { timeoutSeconds: 1800 }) > 1800_000);
  assert.ok(await deadlineOf('pof_ue_compile', {}) >= DEFAULT_CALL_MS);
});

test('a drain, which boots editors for a whole batch, gets hours and not minutes', async () => {
  assert.ok(await deadlineOf('pof_drain_gates', { catalogId: 'items' }) >= 2 * 3600_000);
});
