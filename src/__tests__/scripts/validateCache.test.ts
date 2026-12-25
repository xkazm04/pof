// @vitest-environment node
/** scripts/validate-cache.mjs: the standard/ tests are left out only while nothing they read changed since a green run. */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { validate } from '../../../scripts/validate.mjs';
import { greenRecord, KITS_ROOT, OUTSIDE, standardHash } from '../../../scripts/validate-cache.mjs';
import { makeTempDir } from '../helpers/temp-dirs';

const write = (root: string, file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};

function repo() {
  const root = makeTempDir('pof-validate-cache-');
  write(root, 'standard/packages/a/src/index.ts', 'export const a = 1;');
  write(root, 'standard/vitest.config.ts', '');
  for (const f of OUTSIDE) write(root, f, f);
  const env: Record<string, string> = { POOF_KITS_ROOT: path.join(root, 'kits') };
  const unchanged = greenRecord(root, 'node_modules/.cache/pof-validate/standard-tests.green.json', 'run', { env });
  return { root, env, unchanged };
}

/** One validate run of the one part; says whether the tests ran and what the table says. */
async function run(r: ReturnType<typeof repo>, { status = 0, all = false, during = () => {} } = {}) {
  let ran = false;
  const lines: string[] = [];
  const code = await validate({
    parts: [{ name: 'standard tests', command: 'run', unchanged: r.unchanged }] as never,
    run: async () => { ran = true; during(); return { status, output: '' }; },
    log: (l: string) => { lines.push(l); },
    all,
  });
  return { ran, code, text: lines.join('\n') };
}

describe('the standard tests of validate', () => {
  it('are not run again while nothing they read changed, and the table says since when', async () => {
    const r = repo();
    expect((await run(r)).ran).toBe(true);
    const again = await run(r);
    expect(again).toMatchObject({ ran: false, code: 0 });
    expect(again.text).toMatch(/standard tests\s+same as \d{4}-\d\d-\d\d \d\d:\d\d, not run/);
    expect((await run(r, { all: true })).ran).toBe(true);
  });

  it.each([
    ['a file of standard/', (root: string) => write(root, 'standard/packages/a/src/index.ts', 'export const a = 2;')],
    ['a new file', (root: string) => write(root, 'standard/packages/a/test/new.test.ts', '')],
    ['a removed file', (root: string) => fs.rmSync(path.join(root, 'standard/vitest.config.ts'))],
    ['the lockfile', (root: string) => write(root, 'package-lock.json', 'other')],
    ['what is installed', (root: string) => write(root, 'node_modules/.package-lock.json', 'other')],
    ['the run-folder helper outside standard/', (root: string) => write(root, 'src/__tests__/helpers/run-folder.ts', 'other')],
    ['the kits outside the repo', (root: string) => write(root, 'kits/town/public/town.glb', 'x')],
  ])('run again after a change of %s', async (_what, change) => {
    const r = repo();
    await run(r);
    change(r.root);
    expect((await run(r)).ran).toBe(true);
  });

  it('run again with another node or another POF variable', () => {
    const r = repo();
    const hash = (env: Record<string, string>, node: string) => standardHash(r.root, { env, node });
    expect(hash(r.env, 'v2')).not.toBe(hash(r.env, 'v1'));
    expect(hash({ ...r.env, POF_FFMPEG: 'x' }, 'v1')).not.toBe(hash(r.env, 'v1'));
  });

  it('always run with an opt-in variable set, and keep nothing', async () => {
    const r = repo();
    r.env.POF_COOK_HEAVY = '1';
    await run(r);
    expect((await run(r)).ran).toBe(true);
  });

  it('never count a red or a stopped run, also after an earlier green one', async () => {
    const r = repo();
    await run(r);
    await run(r, { status: 1, all: true });
    expect((await run(r)).ran).toBe(true);
    r.unchanged.forget(); // what a run does first: a run that is killed gets no further
    expect((await run(r)).ran).toBe(true);
  });

  it('keep nothing when a file was saved while they ran', async () => {
    const r = repo();
    await run(r, { during: () => write(r.root, 'standard/late.ts', '') });
    fs.rmSync(path.join(r.root, 'standard/late.ts'));
    expect((await run(r)).ran).toBe(true);
  });

  it('name everything standard/ imports from outside it', () => {
    const files = fs.readdirSync('standard', { recursive: true, encoding: 'utf8' })
      .map((f) => f.replace(/\\/g, '/'))
      .filter((f) => /\.(ts|tsx|mjs)$/.test(f) && !/(^|\/)node_modules\//.test(f));
    const found = new Set<string>();
    const queue = files.map((f) => `standard/${f}`);
    for (const file of queue) {
      for (const [, spec] of fs.readFileSync(file, 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|new URL\(\s*)['"](\.\.?\/[^'"]+\.(?:ts|mjs|json))['"]/g)) {
        const to = path.posix.join(path.posix.dirname(file), spec);
        if (to.startsWith('standard/') || found.has(to) || !fs.existsSync(to)) continue;
        found.add(to);
        queue.push(to);
      }
    }
    expect([...found].filter((f) => !OUTSIDE.includes(f))).toEqual([]);
    expect(found).toContain('src/__tests__/helpers/run-folder.ts');
    expect(fs.readFileSync('standard/packages/trial-world/src/groundSets.ts', 'utf8')).toContain(`'${KITS_ROOT}'`);
  });
});
