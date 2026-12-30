// @vitest-environment node
/**
 * scripts/deletion-boundary.mjs over a tiny inert fixture repo.
 *
 * The fixture files live as `*.txt` under fixtures/deletion-boundary/ so neither tsgo, eslint nor vitest ever
 * picks them up; each run copies them to a temp root with the `.txt` stripped and drives the real CLI there.
 * Nothing here reads the live tree.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'fixtures', 'deletion-boundary');
const SCRIPT = path.resolve(HERE, '..', '..', '..', 'scripts', 'deletion-boundary.mjs');

interface Still { file: string; via: 'import' | 'http'; chain: string[] }
interface DeleteResult {
  mode: 'delete';
  meta: { deletionSetSize: number };
  predicates: Record<string, string>;
  stillReachable: Still[];
  stillReachableTransitive: string[];
  newlyUnreachable: string[];
  testsReferencing: { test: string; imports: string[] }[];
  routesOrphaned: { route: string; url: string; callersBefore: string[] }[];
  routesInSetStillCalled: { route: string; url: string; callers: string[] }[];
}
interface DeadResult { mode: 'dead'; dead: string[]; routesWithoutCaller: string[] }

let root = '';
let runs = 0;

function copyFixture(src: string, dst: string): void {
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, e.name);
    if (e.isDirectory()) {
      fs.mkdirSync(path.join(dst, e.name), { recursive: true });
      copyFixture(from, path.join(dst, e.name));
    } else if (e.name.endsWith('.txt')) {
      fs.copyFileSync(from, path.join(dst, e.name.slice(0, -'.txt'.length)));
    }
  }
}

function run<T>(args: string[]): { json: T; stdout: string } {
  const out = path.join(root, `out-${++runs}.json`);
  const stdout = execFileSync(process.execPath, [SCRIPT, '--root', root, ...args, '--json', out], { encoding: 'utf8' });
  return { json: JSON.parse(fs.readFileSync(out, 'utf8')) as T, stdout };
}

const DELETE_ARGS = ['--delete', 'src/components/old/**', '--delete', 'src/app/legacy/**', '--delete', 'src/app/api/old-thing/**'];

beforeAll(() => {
  root = makeTempDir('deletion-boundary-');
  copyFixture(FIXTURE, root);
});

afterAll(() => {
  if (root.startsWith(os.tmpdir())) fs.rmSync(root, { recursive: true, force: true });
});

describe('deletion-boundary --delete', () => {
  it('sizes the deletion set from the globs', () => {
    const { json } = run<DeleteResult>(DELETE_ARGS);
    expect(json.mode).toBe('delete');
    expect(json.meta.deletionSetSize).toBe(4); // old/Shell, old/Tendril, legacy/page, api/old-thing/route
  });

  it('reports a still-reachable tendril with its import chain, resolving the @/ alias', () => {
    const { json } = run<DeleteResult>(DELETE_ARGS);
    const tendril = json.stillReachable.find((s) => s.file === 'src/components/old/Tendril.tsx');
    expect(tendril?.via).toBe('import');
    expect(tendril?.chain).toEqual(['src/app/page.tsx', 'src/components/live/Home.tsx', 'src/components/old/Tendril.tsx']);
    // Shell is only reachable through the deleted legacy page - it is not a tendril
    expect(json.stillReachable.some((s) => s.file === 'src/components/old/Shell.tsx')).toBe(false);
  });

  it('reports a route inside the set that a tools/ HTTP caller still uses', () => {
    const { json } = run<DeleteResult>(DELETE_ARGS);
    const http = json.stillReachable.find((s) => s.file === 'src/app/api/old-thing/route.ts');
    expect(http?.via).toBe('http');
    expect(http?.chain[0]).toBe('tools/mcp/client.ts');
    expect(json.routesInSetStillCalled.map((r) => r.route)).toEqual(['src/app/api/old-thing/route.ts']);
  });

  it('reports the page calling an API route nested under a route group', () => {
    const route = 'src/app/(game)/api/status/route.ts';
    const routeFile = path.join(root, route);
    const caller = 'src/app/(game)/status/page.tsx';
    const callerFile = path.join(root, caller);
    fs.mkdirSync(path.dirname(routeFile), { recursive: true });
    fs.mkdirSync(path.dirname(callerFile), { recursive: true });
    fs.writeFileSync(routeFile, 'export function GET() { return Response.json({ ready: true }); }');
    fs.writeFileSync(callerFile, '"use client"; export default () => <button onClick={() => fetch("/api/status")}>Refresh</button>;');
    try {
      const { json } = run<DeleteResult>(['--delete', route]);
      expect(json.stillReachable).toContainEqual({ file: route, via: 'http', chain: [caller, `=http=> ${route}`] });
    } finally {
      fs.unlinkSync(routeFile);
      fs.unlinkSync(callerFile);
    }
  });

  it('finds the newly-unreachable survivors as a transitive closure', () => {
    const { json } = run<DeleteResult>(DELETE_ARGS);
    expect(json.newlyUnreachable).toEqual(['src/lib/survivor.ts', 'src/lib/survivorDep.ts']);
  });

  it('lists the tests that import the set or a newly-unreachable file (relative and alias imports)', () => {
    const { json } = run<DeleteResult>(DELETE_ARGS);
    expect(json.testsReferencing).toEqual([
      { test: 'src/__tests__/old.test.ts', imports: ['src/components/old/Shell.tsx'] },
      { test: 'src/__tests__/survivor.test.ts', imports: ['src/lib/survivor.ts'] },
    ]);
  });

  it('orphans a route whose only caller dies, and keeps one a tools/ string caller still calls', () => {
    const { json } = run<DeleteResult>(DELETE_ARGS);
    expect(json.routesOrphaned).toEqual([
      { route: 'src/app/api/orphan/route.ts', url: '/api/orphan', callersBefore: ['src/lib/survivorDep.ts'] },
    ]);
    // /api/kept/[id] is called by the deleted Shell AND by tools/mcp/client.ts via `${BASE}/api/kept/${id}`
    expect(json.routesOrphaned.some((r) => r.route.includes('kept'))).toBe(false);
  });

  it('prints the four sets with their counts and predicates, and is deterministic', () => {
    const a = run<DeleteResult>(DELETE_ARGS);
    const b = run<DeleteResult>(DELETE_ARGS);
    for (const head of ['1. still-reachable (2)', '2. newly-unreachable (2)', '3. tests-referencing (2)', '4. routes-orphaned (1)']) {
      expect(a.stdout).toContain(head);
    }
    const strip = (s: string) => s.replace(/\d+ ms/, '');
    expect(strip(a.stdout)).toBe(strip(b.stdout));
    expect(a.json.predicates.newlyUnreachable.length).toBeGreaterThan(20);
  });
});

describe('deletion-boundary --dead', () => {
  it('lists files reachable from no root, excluding tests; comments, strings and script imports are honoured', () => {
    const { json } = run<DeadResult>(['--dead']);
    // dead.ts is named only inside a comment and a string; testOnly.ts only by a test
    expect(json.dead).toEqual(['src/lib/dead.ts', 'src/lib/testOnly.ts']);
    // index-file + .js->.ts resolution kept these alive; scripts/ import kept scriptOnly alive
    for (const live of ['src/lib/index-dir/index.ts', 'src/lib/esm.ts', 'src/lib/scriptOnly.ts', 'src/lib/routeDep.ts']) {
      expect(json.dead).not.toContain(live);
    }
    expect(json.routesWithoutCaller).toEqual([]);
  });
});
