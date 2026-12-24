import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS } from './tools/index.js';
import type { ToolDef } from './tools/shared.js';
import type { PofClient } from './pofClient.js';
import { LOCAL_ONLY } from './coverage.js';
import { connectMcp, NO_POOF } from './harness.js';

/**
 * ── Tool annotations are claims; this guard pins them to behaviour ──
 *
 * `tools/list` advertises MCP `ToolAnnotations` (readOnlyHint / destructiveHint /
 * idempotentHint / openWorldHint) so a host can tier consent: auto-approve the reads,
 * confirm the writes and the council runs. A hint is prose unless something checks it, and
 * the dangerous direction is a WRITE wearing `readOnlyHint: true`: a host that trusts this
 * server would then auto-approve an overwritten answer or a paid run.
 *
 * So, for every tool annotated read-only, this test drives its handler against a
 * recording client and asserts it never POSTs.
 */

interface Call { method: 'GET' | 'POST'; path: string }

function probeArgs(t: ToolDef): Record<string, unknown> {
  const schema = t.inputSchema as { properties?: Record<string, any>; required?: string[] };
  const args: Record<string, unknown> = { ...(t.example?.args ?? {}) };
  for (const key of schema.required ?? []) {
    if (key in args) continue;
    const spec = schema.properties?.[key];
    switch (spec?.type) {
      case 'string': args[key] = spec.enum ? spec.enum[0] : 'probe'; break;
      case 'number': args[key] = 1; break;
      case 'object': args[key] = {}; break;
      case 'array': args[key] = []; break;
      case 'boolean': args[key] = false; break;
      default: args[key] = 'probe';
    }
  }
  return args;
}

async function probe(t: ToolDef): Promise<Call[]> {
  const args = probeArgs(t);
  const calls: Call[] = [];
  const pof = {
    get: async (p: string) => { calls.push({ method: 'GET', path: p }); return {}; },
    post: async (p: string) => { calls.push({ method: 'POST', path: p }); return {}; },
  } as unknown as PofClient;
  try {
    await t.handler(args, pof);
  } catch {
    /* a validation throw after the first call is fine — the calls made are what we judge */
  }
  return calls;
}

test('every tool declares a complete, internally consistent annotation block', () => {
  for (const t of TOOLS) {
    const a = t.annotations;
    assert.ok(a && typeof a === 'object', `${t.name}: missing annotations`);
    assert.ok(typeof a.title === 'string' && a.title.length > 2, `${t.name}: annotations.title`);
    for (const k of ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'] as const) {
      assert.equal(typeof a[k], 'boolean', `${t.name}: annotations.${k} must be a boolean verdict, not absent`);
    }
    if (a.readOnlyHint) {
      assert.equal(a.destructiveHint, false, `${t.name}: read-only cannot be destructive`);
      assert.equal(a.idempotentHint, true, `${t.name}: a read is idempotent by definition`);
    }
  }
});

test('a static example belongs to a read-only tool', () => {
  assert.deepEqual(TOOLS.filter((t) => t.example && !t.annotations.readOnlyHint).map((t) => t.name), [], 'write tools with a static example');
});

test('the tool that spends model calls says it reaches beyond this machine, and no other does', () => {
  assert.deepEqual(TOOLS.filter((t) => t.annotations.openWorldHint).map((t) => t.name), ['pof_council_run']);
});

test('a read-only tool never POSTs', async () => {
  const violations: string[] = [];
  for (const t of TOOLS) {
    if (!t.annotations.readOnlyHint) continue;
    const calls = await probe(t);
    if (typeof LOCAL_ONLY[t.name] === 'string') {
      // Declared routeless in coverage.ts: it answers inside this process, so there is no POST for the hint to be
      // lying about. The declaration must be true: a "local-only" tool that reaches a route is an unverified hint.
      assert.deepEqual(calls, [], `${t.name}: declared LOCAL_ONLY but reached ${calls.map((c) => `${c.method} ${c.path}`).join(', ')}`);
      continue;
    }
    assert.ok(calls.length > 0, `${t.name}: read-only tool reached no route — unprobeable, so its hint is unverified (declare it in coverage.ts → LOCAL_ONLY with a reason if it genuinely calls none)`);
    for (const c of calls) if (c.method === 'POST') violations.push(`${t.name} → POST ${c.path}`);
  }
  assert.deepEqual(violations, [], 'read-only tools that POST');
});

test('tools/list over stdio advertises the same annotations the registry declares', async () => {
  const mcp = await connectMcp({ POF_APP_ORIGIN: NO_POOF });
  try {
    const listed = await mcp.listTools();
    const byName = new Map(TOOLS.map((t) => [t.name, t.annotations]));
    for (const t of listed) {
      assert.deepEqual(t.annotations, byName.get(t.name), `${t.name}: advertised annotations differ from the registry`);
    }
  } finally {
    await mcp.close();
  }
});
