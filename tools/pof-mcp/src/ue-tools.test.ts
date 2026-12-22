import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UE_TOOLS } from './tools/ue.js';
import type { ToolDef } from './tools/shared.js';
import { PofApiError, type PofClient } from './pofClient.js';

/** A PofClient that records calls and can be told what a given path returns / throws. */
function recorder(responses: Record<string, unknown> = {}) {
  const calls: Array<{ method: 'get' | 'post'; path: string; body?: unknown }> = [];
  const reply = (path: string) => {
    const key = Object.keys(responses).find((k) => path.startsWith(k));
    const v = key ? responses[key] : { ok: true };
    if (v instanceof Error) throw v;
    return v;
  };
  const pof = {
    get: async (path: string) => { calls.push({ method: 'get', path }); return reply(path); },
    post: async (path: string, body: unknown) => { calls.push({ method: 'post', path, body }); return reply(path); },
  } as unknown as PofClient;
  return { pof, calls };
}

function tool(name: string): ToolDef {
  const t = UE_TOOLS.find((x) => x.name === name);
  assert.ok(t, `tool ${name} not registered`);
  return t!;
}

const SETTLE = '/api/pipeline-artifacts/drain/settle-test';

// ── pof_ue_status: the reachability probe answers from any session ───────────

test('pof_ue_status answers connected:false with the reason when the bridge is offline', async () => {
  const { pof } = recorder({ '/api/pof-bridge/status': new PofApiError('PoF Bridge is not reachable on port 30040', 503) });
  assert.deepEqual(await tool('pof_ue_status').handler({}, pof), {
    connected: false,
    reason: 'PoF Bridge is not reachable on port 30040',
  });
});

test('pof_ue_status says connected:true beside the plugin\'s own report', async () => {
  const { pof } = recorder({ '/api/pof-bridge/status': { pluginVersion: '1.2', editorState: 'idle' } });
  assert.deepEqual(await tool('pof_ue_status').handler({}, pof), { connected: true, pluginVersion: '1.2', editorState: 'idle' });
});

test('pof_ue_status does not call a broken plugin, a refused token or a dead PoF "offline"', async () => {
  for (const e of [new PofApiError('Plugin status error: malformed reply', 502), new PofApiError('auth token wrong', 401), new PofApiError('PoF backend not reachable')]) {
    const { pof } = recorder({ '/api/pof-bridge/status': e });
    await assert.rejects(() => tool('pof_ue_status').handler({}, pof), (x: unknown) => x === e);
  }
});

// ── pof_ue_build / pof_ue_build_control: every action and option of the build route ──

const BUILD_ROUTE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src/app/api/ue5-bridge/build/route.ts');

test('pof_ue_build offers exactly the platforms, configurations and target types the route accepts', () => {
  const src = fs.readFileSync(BUILD_ROUTE, 'utf8');
  const listed = (name: string) => [...(new RegExp(`const ${name}[^=]*= \\[([^\\]]*)\\]`).exec(src)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const { properties } = tool('pof_ue_build').inputSchema as { properties: Record<string, { enum?: string[] }> };
  for (const [field, constant] of [['platform', 'PLATFORMS'], ['configuration', 'CONFIGURATIONS'], ['targetType', 'TARGET_TYPES']]) {
    assert.ok(listed(constant).length > 0, `${constant} not found in the route`);
    assert.deepEqual(properties[field]?.enum, listed(constant), field);
  }
});

test('pof_ue_build forwards the target type and the extra arguments', async () => {
  const { pof, calls } = recorder();
  const args = { projectPath: 'C:/G', targetName: 'G', ueVersion: '5.7', targetType: 'Game', configuration: 'Shipping', additionalArgs: ['-NoUBA'] };
  await tool('pof_ue_build').handler(args, pof);
  assert.deepEqual(calls[0].body, { action: 'start', ...args });
});

test('pof_ue_build_control aborts or repeats a build by its id', async () => {
  const { pof, calls } = recorder();
  await tool('pof_ue_build_control').handler({ action: 'abort', buildId: 'b1' }, pof);
  await tool('pof_ue_build_control').handler({ action: 'rebuild', buildId: 'b1' }, pof);
  assert.deepEqual(calls, [
    { method: 'post', path: '/api/ue5-bridge/build', body: { action: 'abort', buildId: 'b1' } },
    { method: 'post', path: '/api/ue5-bridge/build', body: { action: 'rebuild', buildId: 'b1' } },
  ]);
  await assert.rejects(() => Promise.resolve().then(() => tool('pof_ue_build_control').handler({ action: 'stop', buildId: 'b1' }, pof)), /abort.*rebuild/);
});

test('pof_ue_scan_project requires the module the route refuses a UE project without', () => {
  const src = fs.readFileSync(path.resolve(path.dirname(BUILD_ROUTE), '..', '..', 'filesystem/scan-project/route.ts'), 'utf8');
  assert.match(src, /moduleName is required for UE5 projects/, 'the route no longer needs it: make it optional here');
  assert.deepEqual((tool('pof_ue_scan_project').inputSchema as { required: string[] }).required, ['projectPath', 'moduleName']);
});

// ── pof_package_preflight: the maps asked for are the maps checked ───────────

test('pof_package_preflight sends the maps under the name the route reads', async () => {
  const { pof, calls } = recorder();
  const args = { projectPath: 'C:/G', projectName: 'G', ueVersion: '5.7' };
  await tool('pof_package_preflight').handler({ ...args, mapsToInclude: ['/Game/Maps/Arena'] }, pof);
  await tool('pof_package_preflight').handler(args, pof);
  assert.deepEqual(calls.map((c) => c.body), [{ ...args, mapsToInclude: ['/Game/Maps/Arena'] }, args]);
  const { properties } = tool('pof_package_preflight').inputSchema as { properties: Record<string, unknown> };
  assert.equal('mapName' in properties, false, 'mapName drives nothing in the route, so the tool must not offer it');
});

// ── pof_ue_run_tests — running a test now settles the gate waiting on it ──────

test('pof_ue_run_tests settles the deferred gates from the run payload', async () => {
  const { pof, calls } = recorder({
    '/api/pof-bridge/test': { status: 'passed', testId: 'VSSwordTest_1' },
    [SETTLE]: { matched: 1, settled: 1, passed: 1, note: 'Settled 1 gate(s)' },
  });
  const out = await tool('pof_ue_run_tests').handler({ filter: 'VSSwordTest', catalogId: 'items' }, pof) as Record<string, unknown>;

  assert.equal(calls.length, 2);
  assert.equal(calls[0].path.startsWith('/api/pof-bridge/test'), true);
  assert.equal(calls[1].path, SETTLE);
  // The RAW plugin payload is handed to the server, which owns all the verdict truth.
  assert.deepEqual(calls[1].body, {
    testName: 'VSSwordTest',
    result: { status: 'passed', testId: 'VSSwordTest_1' },
    catalogId: 'items',
  });
  assert.deepEqual(out.settle, { matched: 1, settled: 1, passed: 1, note: 'Settled 1 gate(s)' });
});

test('pof_ue_run_tests with settle:false runs the test and writes back nothing', async () => {
  const { pof, calls } = recorder();
  const out = await tool('pof_ue_run_tests').handler({ filter: 'VSSwordTest', settle: false }, pof) as Record<string, unknown>;
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path.startsWith('/api/pof-bridge/test'), true);
  assert.deepEqual(out.settle, { skipped: 'settle:false — no gate was updated' });
});

test('pof_ue_run_tests REPORTS a refused settle (drain lease 409) instead of implying a flip', async () => {
  const { pof } = recorder({
    '/api/pof-bridge/test': { status: 'passed' },
    [SETTLE]: new Error('drain in flight for items/sword — refusing to settle over it'),
  });
  const out = await tool('pof_ue_run_tests').handler({ filter: 'VSSwordTest' }, pof) as { settle: { settled: number; error: string } };
  assert.equal(out.settle.settled, 0);
  assert.match(out.settle.error, /refusing to settle over it/);
});

// ── pof_ue_test_results — the poll-then-settle half ───────────────────────────

test('pof_ue_test_results settles only when a testName is given', async () => {
  const { pof, calls } = recorder({
    '/api/pof-bridge/test': { results: [{ testId: 'VSSwordTest_1', status: 'passed' }] },
    [SETTLE]: { matched: 1, settled: 1 },
  });

  // Plain read — no write-back, and the raw payload is returned unwrapped (unchanged shape).
  const raw = await tool('pof_ue_test_results').handler({}, pof) as Record<string, unknown>;
  assert.equal(calls.length, 1);
  assert.ok(Array.isArray(raw.results));

  const settled = await tool('pof_ue_test_results').handler({ testName: 'VSSwordTest' }, pof) as Record<string, unknown>;
  assert.equal(calls.length, 3);
  assert.equal(calls[2].path, SETTLE);
  assert.deepEqual(settled.settle, { matched: 1, settled: 1 });
});

// ── pof_package_history — the read an AGENT makes must be project-scoped ──────
//
// `build_history.project_id` is scoped own-plus-legacy: an unscoped read sees ONLY the
// unattributed `''` rows. This tool passed no project at all, so every headless query of
// build history answered from the pre-attribution set and could not see anything cooked
// since. Same regression class as wave 20 (insertBuild) and wave 23 (browser surface).

const HISTORY = '/api/packaging/history';

function historyRecorder() {
  return recorder({
    // action=scope is matched FIRST by longest-prefix intent; the recorder matches on
    // startsWith, so both land on the same key and we discriminate by query string.
    [HISTORY]: { builds: [], scope: { projectId: '', unscoped: true, totalRows: 6, legacyRows: 6, ownedRows: 0, foreignRows: 0, projects: [], distinctProjects: 0 } },
  });
}

test('pof_package_history declares projectPath in its input schema', () => {
  const schema = tool('pof_package_history').inputSchema as {
    properties: Record<string, unknown>;
    additionalProperties?: boolean;
  };
  assert.ok(
    'projectPath' in schema.properties,
    'the tool cannot be scoped at all: no project parameter is declared, so an agent literally cannot ask for its own builds',
  );
});

test('pof_package_history FORWARDS projectPath to the route (explicitly, never inferred)', async () => {
  const { pof, calls } = historyRecorder();
  await tool('pof_package_history').handler(
    { action: 'list', projectPath: 'C:/Users/kazda/Documents/Unreal Projects/PoF' },
    pof,
  );
  const listCall = calls.find((c) => c.path.includes('action=list'));
  assert.ok(listCall, 'no list request was made');
  assert.match(
    listCall!.path,
    /projectPath=C%3A%2FUsers%2Fkazda%2FDocuments%2FUnreal\+Projects%2FPoF/,
    `the project was dropped on the way to the route: ${listCall!.path}`,
  );
});

test('pof_package_history states the scope it read and what it could not see', async () => {
  const { pof, calls } = historyRecorder();
  const out = await tool('pof_package_history').handler({ action: 'list' }, pof) as {
    result: unknown;
    scope: { scoped: boolean; projectPath: string | null; note: string; counts: unknown };
  };
  // The raw route payload survives unchanged beside the disclosure.
  assert.deepEqual((out.result as { builds: unknown[] }).builds, []);
  assert.equal(out.scope.scoped, false);
  assert.equal(out.scope.projectPath, null);
  assert.match(out.scope.note, /UNSCOPED/, 'an unscoped read must SAY it is unscoped');
  assert.match(out.scope.note, /legacy/i);
  // And the route's own scope counts ride along, so 0 builds reads as "another project
  // owns these" rather than "you have never built".
  assert.equal((out.scope.counts as { totalRows: number }).totalRows, 6);
  assert.ok(calls.some((c) => c.path.includes('action=scope')), 'the scope disclosure was never fetched');
});

test('pof_package_history reports a failed scope lookup instead of swallowing it', async () => {
  const calls: Array<{ path: string }> = [];
  const pof = {
    get: async (path: string) => {
      calls.push({ path });
      if (path.includes('action=scope')) throw new Error('backend exploded');
      return { builds: [] };
    },
    post: async () => ({}),
  } as unknown as import('./pofClient.js').PofClient;
  const out = await tool('pof_package_history').handler({ action: 'list', projectPath: 'C:/p' }, pof) as {
    scope: { scoped: boolean; counts: { error?: string } };
  };
  assert.equal(out.scope.scoped, true);
  assert.match(out.scope.counts.error ?? '', /backend exploded/);
});

test('pof_ue_verify_semantic says an item needs its module: the same id exists in several', () => {
  const { items } = tool('pof_ue_verify_semantic').inputSchema.properties as { items: { items: { properties?: Record<string, unknown>; required?: string[] } } };
  assert.deepEqual(Object.keys(items.items.properties ?? {}).sort(), ['itemId', 'moduleId']);
  assert.deepEqual(items.items.required, ['moduleId', 'itemId']);
  const route = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src/app/api/filesystem/verify-semantic/route.ts'), 'utf8');
  assert.match(route, /getExpectationsFor\(/, 'the route still reads the module of an item');
});

test('a scan that found no source file says so: a wrong moduleName looks the same as a project without C++', async () => {
  const none = { projectType: 'ue5', classes: [], sourceFileCount: 0, truncated: false };
  const args = { projectPath: 'C:/Game', moduleName: 'Gmae' };
  const { pof } = recorder({ '/api/filesystem/scan-project': none, '/api/filesystem/scan-assets': { assets: [], dependencies: [] }, '/api/asset-code-oracle': { violations: [] } });
  const scan = await tool('pof_ue_scan_project').handler(args, pof) as { note?: string };
  assert.match(scan.note ?? '', /Source\/Gmae.*moduleName/);
  const audit = await tool('pof_asset_code_oracle').handler(args, pof) as { scanned: { note?: string } };
  assert.match(audit.scanned.note ?? '', /Source\/Gmae.*moduleName/);
  const { pof: full } = recorder({ '/api/filesystem/scan-project': { ...none, sourceFileCount: 12 } });
  assert.equal('note' in (await tool('pof_ue_scan_project').handler(args, full) as object), false);
});

// ── pof_asset_code_oracle: from the project on disk ──────────────────────────

test('the asset-code oracle scans the project itself, so no scan has to pass through the agent', async () => {
  const sent: Array<[string, Record<string, unknown>]> = [];
  const pof = {
    post: async (path: string, body: Record<string, unknown>) => {
      sent.push([path, body]);
      if (path.endsWith('scan-project')) return { classes: [{ name: 'AHero' }], truncated: true };
      if (path.endsWith('scan-assets')) return { assets: [{ name: 'BP_Hero' }, { name: 'M_Hero' }], dependencies: [{ from: 'a', to: 'b' }], truncated: false };
      return { violations: [] };
    },
  } as unknown as PofClient;
  const oracle = UE_TOOLS.find((t) => t.name === 'pof_asset_code_oracle')!;
  const out = await oracle.handler({ projectPath: 'C:/Game', moduleName: 'Game' }, pof) as { violations: unknown[]; scanned: Record<string, unknown> };
  assert.deepEqual(sent.at(-1), ['/api/asset-code-oracle', { classes: [{ name: 'AHero' }], assets: [{ name: 'BP_Hero' }, { name: 'M_Hero' }], dependencies: [{ from: 'a', to: 'b' }] }]);
  assert.deepEqual(out.violations, []);
  assert.equal(out.scanned.classes, 1);
  assert.equal(out.scanned.assets, 2);
  assert.match(String(out.scanned.partial), /Source/, 'a scan that stopped at its cap is said to be partial');
  await assert.rejects(async () => oracle.handler({}, pof), /projectPath/);
  await assert.rejects(async () => oracle.handler({ projectPath: 'C:/Game' }, pof), /moduleName/);
});
