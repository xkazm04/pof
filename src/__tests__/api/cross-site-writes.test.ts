/**
 * Every route that writes refuses a request from another website.
 *
 * A page anywhere can POST text/plain to localhost with no CORS preflight, and none of these
 * handlers looks at Content-Type. Both halves read the routes from disk, so a new writer cannot be
 * added open: one looks for a guard in every writing handler, the other calls each with a foreign Origin.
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
const COMPUTES_ONLY = ['asset-code-oracle', 'blueprint-transpiler'];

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
    expect(writers.length).toBeGreaterThan(20);
    expect(writers.filter((r) => !listed.has(r.name)).flatMap((r) => openVerbs(r.text).map((v) => `${v} ${r.name}`))).toEqual([]);
  });

  /** A guard answers before anything is read, stored or started, so calling the real handlers is safe. */
  const called = writers.filter((r) => /^(council|games|story)\b/.test(r.name));

  it.each(called.map((r) => r.name))('%s answers a foreign Origin with 403 on every writing verb', async (name) => {
    const route = called.find((r) => r.name === name)!;
    const verbs = [...route.text.matchAll(VERB)].map((m) => m[1]);
    const mod = (await import(/* @vite-ignore */ route.file)) as Record<string, (r: NextRequest, ctx: unknown) => Promise<Response>>;
    const params = { gameId: 'gtai', runId: 'x', seatId: 'x', id: 'x', graphId: 'x', jobId: 'x' };
    for (const method of verbs) for (const origin of ['https://evil.example', 'null']) {
      const r = await mod[method](new NextRequest(`http://localhost:3001/api/${name}?id=x`, {
        method,
        headers: { host: 'localhost:3001', 'Content-Type': 'text/plain', origin },
        ...(method === 'DELETE' ? {} : { body: '[]' }),
      }), { params: Promise.resolve(params) });
      expect(r.status, `${method} from ${origin}`).toBe(403);
    }
  });
});
