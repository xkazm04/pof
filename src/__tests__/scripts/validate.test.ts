// @vitest-environment node
/** scripts/validate.mjs: every part runs also after a red one, and a build that could break a running app is left out. */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { productionServer, validate, why } from '../../../scripts/validate.mjs';
import { swapIn } from '../../../tools/pof-mcp/scripts/build.mjs';
import { makeTempDir } from '../helpers/temp-dirs';

type Part = { name: string; command: string; together?: boolean; unsafe?: () => string };

async function run(parts: Part[], results: Record<string, { status: number | null; output: string }> = {}) {
  const ran: string[] = [];
  const lines: string[] = [];
  const code = await validate({
    parts: parts as never,
    run: async (part: Part) => { ran.push(part.name); return results[part.name] ?? { status: 0, output: '' }; },
    log: (l: string) => { lines.push(l); },
    now: () => 0,
  });
  return { code, ran, text: lines.join('\n') };
}

const PARTS: Part[] = [{ name: 'types', command: 'a', together: true }, { name: 'tests', command: 'b' }, { name: 'build', command: 'c' }];

describe('validate', () => {
  it('is 0 when every part is green', async () => {
    expect((await run(PARTS)).code).toBe(0);
  });

  it('runs every part after a red one and says why in the table', async () => {
    const r = await run(PARTS, { types: { status: 2, output: 'checking\nsrc/a.ts(1,1): error TS2322: no\n' }, tests: { status: null, output: 'spawn npm ENOENT' } });
    expect(r.ran).toEqual(['types', 'tests', 'build']);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/types\s+RED\s+0 s\s+src\/a\.ts\(1,1\): error TS2322: no\n/);
    expect(r.text).toContain('spawn npm ENOENT');
    expect(r.text).toMatch(/build\s+green/);
  });

  it('does not run a part that says it is unsafe, and is not green then', async () => {
    const r = await run([{ name: 'build', command: 'c', unsafe: () => 'left out: a server is running' }]);
    expect(r.ran).toEqual([]);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/build\s+LEFT OUT/);
  });

  it('takes the lines that say why, else the last ones', () => {
    expect(why('ok\n FAIL  src/a.test.ts > x\nAssertionError: no\n', 2)).toEqual(['FAIL  src/a.test.ts > x', 'AssertionError: no']);
    expect(why('one\ntwo\nthree\n', 2)).toEqual(['two', 'three']);
  });

  it('leaves the build out while next start serves from this repo, not for next dev or another repo', () => {
    const list = (stdout: string, status = 0) => () => ({ status, stdout });
    const line = (root: string, verb: string) => `"node.exe" "${root}\\node_modules\\next\\dist\\bin\\next" ${verb} -p 3001`;
    expect(productionServer(list(line('C:\\repo', 'start')), 'C:/repo')).toMatch(/production server/);
    expect(productionServer(list(line('C:\\repo', 'dev')), 'C:/repo')).toBe('');
    expect(productionServer(list(line('C:\\other', 'start')), 'C:/repo')).toBe('');
    expect(productionServer(list('', 1), 'C:/repo')).toMatch(/could not see/);
  });
});

describe('the pof-mcp build', () => {
  const write = (dir: string, file: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); };

  it('replaces the files of dist and drops the ones no longer built', () => {
    const root = makeTempDir('pof-mcp-swap-');
    const stage = path.join(root, 'stage');
    const dist = path.join(root, 'dist');
    write(dist, 'index.js', 'old');
    write(dist, 'gone/old.js', 'old');
    write(stage, 'index.js', 'new');
    write(stage, 'tools/a.js', 'new');
    swapIn(stage, dist);
    expect(fs.readFileSync(path.join(dist, 'index.js'), 'utf8')).toBe('new');
    expect(fs.readFileSync(path.join(dist, 'tools/a.js'), 'utf8')).toBe('new');
    expect(fs.existsSync(path.join(dist, 'gone'))).toBe(false);
  });

  it('leaves dist alone when nothing was built', () => {
    const root = makeTempDir('pof-mcp-swap-');
    write(path.join(root, 'dist'), 'index.js', 'old');
    expect(() => swapIn(path.join(root, 'stage'), path.join(root, 'dist'))).toThrow(/left as it was/);
    expect(fs.existsSync(path.join(root, 'dist/index.js'))).toBe(true);
  });
});
