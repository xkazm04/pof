/**
 * Every route that writes refuses a request from another website.
 *
 * A page anywhere can POST text/plain to localhost with no CORS preflight, and none of these
 * handlers looks at Content-Type. The first half calls each writer of the shared app routes with a
 * foreign Origin. The second half walks every route file, so a new writer cannot be added open.
 */
import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-vitest/cross-site-writes-${process.pid}/pof.db`;
});

const API = join(process.cwd(), 'src', 'app', 'api');
const VERB = /export (?:const|async function|function) (POST|PUT|PATCH|DELETE)\b/g;
const GUARD = /\b(?:requireOperator|refuseCrossSite|statusGateRefusal|gateRefusal|localOrigin)\(/;

/** Answers from the body alone: nothing is stored, spent, read from disk or started. */
const COMPUTES_ONLY = [
  'asset-code-oracle', 'blueprint-transpiler', 'combat-simulator', 'economy-simulator/goal-seek',
  'economy-simulator/sweep', 'game-design-doc', 'post-process-studio', 'project-health', 'workflow-dag', 'one-shot/analyze',
];

/** Writers still open to any website. It reached zero on 2026-12-23 and stays there. */
const STILL_OPEN: string[] = [];

function routes(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? routes(join(dir, e.name)) : e.name === 'route.ts' ? [join(dir, e.name)] : []);
}
const writers = routes(API)
  .map((file) => ({ file: file.replace(/\\/g, '/'), name: relative(API, file).replace(/\\/g, '/').replace(/\/route\.ts$/, ''), text: readFileSync(file, 'utf8') }))
  .filter((r) => r.text.match(VERB));

/**
 * The writing verbs whose own handler holds no check: one guarded verb does not cover the next one in
 * the same file. `export const POST = cancel` is read where `cancel` is defined.
 */
function openVerbs(text: string): string[] {
  const marks = [...text.matchAll(/^export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b(?: = (\w+);)?/gm)];
  return marks.filter((m, i) => {
    const handler = m[2] ? text.slice(text.indexOf(`const ${m[2]} =`), marks[0].index) : text.slice(m.index, marks[i + 1]?.index);
    return m[1] !== 'GET' && !GUARD.test(handler);
  }).map((m) => m[1]);
}

describe('every writing route refuses another website', () => {
  it('has a guard on each writing verb, or is on a list that says why not', () => {
    const listed = new Set([...COMPUTES_ONLY, ...STILL_OPEN]);
    expect(writers.length).toBeGreaterThan(80);
    expect(writers.filter((r) => !listed.has(r.name)).flatMap((r) => openVerbs(r.text).map((v) => `${v} ${r.name}`))).toEqual([]);
  });

  const SHARED = [
    'ai-testing', 'animations/mixamo-result', 'audio/import-result', 'balance-baseline', 'checklist/complete',
    'crash-analyzer', 'economy-simulator', 'evaluator/results', 'feature-matrix', 'feature-matrix/import',
    'gdd-compliance', 'level-design/procgen-result', 'level-design/scatter-result', 'level-design/sync-result',
    'model-policy', 'module-scan/import', 'packaging/history', 'project-progress', 'project-rules', 'recent-projects',
    'regression-tracker', 'session-analytics', 'session-log', 'telemetry', 'texture-maps', 'ue-test-scaffold', 'ue5-source/parse',
    'visual-gen/fbx-convert', 'visual-gen/generate/recover', 'visual-gen/library', 'visual-gen/library/[id]',
    'visual-gen/library/collections', 'visual-gen/library/collections/[id]', 'visual-gen/library/collections/[id]/items',
    'visual-gen/materials', 'visual-gen/rig-check', 'visual-gen/style-dna', 'visual-gen/style-dna/fork',
  ];

  it.each(SHARED)('%s answers a foreign Origin with 403 on every writing verb', async (name) => {
    const route = writers.find((r) => r.name === name)!;
    const verbs = [...route.text.matchAll(VERB)].map((m) => m[1]);
    expect(verbs.length).toBeGreaterThan(0);
    const mod = (await import(/* @vite-ignore */ route.file)) as Record<string, (r: NextRequest, ctx: unknown) => Promise<Response>>;
    for (const method of verbs) {
      const send = (origin?: string) => mod[method](new NextRequest(`http://localhost:3001/api/${name}?id=x`, {
        method,
        headers: { host: 'localhost:3001', 'Content-Type': 'text/plain', ...(origin ? { origin } : {}) },
        ...(method === 'DELETE' ? {} : { body: '[]' }),
      }), { params: Promise.resolve({ id: 'x' }) });
      expect((await send('https://evil.example')).status, method).toBe(403);
      expect((await send('null')).status, method).toBe(403);
      // The app's own page and a callback that is no page still get past the guard.
      expect((await send('http://localhost:3001')).status, method).not.toBe(403);
      expect((await send()).status, method).not.toBe(403);
    }
  });
});
