import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOLS } from './tools/index.js';
import type { ToolDef } from './tools/shared.js';
import type { PofClient } from './pofClient.js';
import { LOCAL_ONLY } from './coverage.js';

/**
 * Every tool against the app's real route tree. pof-mcp reaches the app only over HTTP, so nothing the compiler sees
 * breaks when a route is renamed or deleted under a tool. Each handler runs against a recording client, and every call
 * it makes must resolve to a `route.ts` that exports the method.
 */

/** <repo>/tools/pof-mcp/{src,dist}/… → <repo>/src/app/api. */
const API_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src', 'app', 'api');

interface Call { method: 'GET' | 'POST'; path: string }

/** Calls whose route depends on an argument the schema does not require. */
const MORE_ARGS: Record<string, Array<Record<string, unknown>>> = {
  pof_story_graph: [{ graphId: 'arc-1' }],
  pof_story_walk: [{ jobId: 'job-1' }],
  poof_inbox: [{}],
  poof_series_get: [{ series: 'demo' }, { series: 'demo', part: 'my-game' }, { series: 'demo', drift: true }],
  poof_status_write: [{ op: 'setSeries', seriesId: 'demo', gameId: undefined }],
  poof_net_get: [{ of: undefined, node: 'record:weapons/lantern' }, { of: undefined, stale: true }],
  // Without the owner's yes it only reads the presets.
  pof_council_run: [{ confirmed: true }],
};

/** A tool's own example, then a value for every required argument. */
function probeArgs(t: ToolDef, more: Record<string, unknown>): Record<string, unknown> {
  const { properties = {}, required = [] } = t.inputSchema as { properties?: Record<string, { type?: string; enum?: unknown[] }>; required?: string[] };
  const byType: Record<string, unknown> = { number: 1, integer: 1, object: {}, array: [], boolean: false };
  const args: Record<string, unknown> = { ...t.example?.args };
  for (const key of required) args[key] ??= properties[key]?.enum?.[0] ?? byType[properties[key]?.type ?? ''] ?? 'probe';
  if (t.name === 'poof_status_write') args.gameId = 'my-game';
  return { ...args, ...more };
}

async function probe(t: ToolDef): Promise<{ calls: Call[]; error: string | null }> {
  const calls: Call[] = [];
  // One pending click, so the inbox also reads the snapshot it names its targets from; a finished walk, so a wait ends.
  const answer = { items: [{ id: 'ib-1', kind: 'answer', payload: {} }], studio: [], jobId: 'job-1', state: 'done', status: 'done' };
  const pof = {
    get: async (p: string) => { calls.push({ method: 'GET', path: p }); return answer; },
    post: async (p: string) => { calls.push({ method: 'POST', path: p }); return answer; },
  } as unknown as PofClient;
  try {
    for (const more of [{}, ...(MORE_ARGS[t.name] ?? [])]) await t.handler(probeArgs(t, more), pof);
    return { calls, error: null };
  } catch (e) {
    return { calls, error: e instanceof Error ? e.message : String(e) };
  }
}

/** `/api/games/demo/where` → the `route.ts` that answers it, walking the App Router tree; null when none does. */
function routeFile(requestPath: string): string | null {
  let dir = API_DIR;
  for (const seg of requestPath.split('?')[0].replace(/^\/api\//, '').split('/')) {
    const exact = path.join(dir, seg);
    if (fs.existsSync(exact)) { dir = exact; continue; }
    const dynamic = fs.readdirSync(dir).find((d) => /^\[.*\]$/.test(d));
    if (!dynamic) return null;
    dir = path.join(dir, dynamic);
  }
  const file = path.join(dir, 'route.ts');
  return fs.existsSync(file) ? file : null;
}

const PROBED = await Promise.all(TOOLS.map(async (tool) => ({ tool, ...(await probe(tool)) })));

test('every tool reaches a route, or says in LOCAL_ONLY that it calls none', () => {
  const blind = PROBED
    .filter((p) => p.error || (p.calls.length === 0 && typeof LOCAL_ONLY[p.tool.name] !== 'string'))
    .map((p) => `${p.tool.name}: ${p.error ?? 'made no route call at all'}`);
  assert.deepEqual(blind, [], 'the route check below is blind to these tools');
});

test('LOCAL_ONLY names real tools that call no route', () => {
  assert.deepEqual(Object.keys(LOCAL_ONLY).filter((n) => !TOOLS.some((t) => t.name === n)), []);
  assert.deepEqual(PROBED.filter((p) => LOCAL_ONLY[p.tool.name] && p.calls.length).map((p) => p.tool.name), []);
});

test('every route a tool calls exists in the app and exports the method', () => {
  assert.ok(fs.existsSync(API_DIR), `cannot find the app routes at ${API_DIR}`);
  const missing: string[] = [];
  for (const { tool, calls } of PROBED) {
    for (const c of calls) {
      const file = routeFile(c.path);
      if (!file) missing.push(`${tool.name}: no route.ts for ${c.path}`);
      else if (!new RegExp(`export ((?:async )?function|const) ${c.method}\\b`).test(fs.readFileSync(file, 'utf8'))) missing.push(`${tool.name}: ${path.relative(API_DIR, file)} exports no ${c.method}`);
    }
  }
  assert.deepEqual(missing, []);
});
