// @vitest-environment node
/** scripts/tool-path.mjs: a checkout without `node_modules` still finds its tools, and says what to do when it cannot. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { mainCheckout, toolPath } from '../../../scripts/tool-path.mjs';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const dir = makeTempDir('pof-tool-path-');
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const put = (rel: string, text: string) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };

// A main checkout with one package, and a worktree in it that has none: the shape of `.claude/worktrees/<name>`.
const main = path.join(dir, 'main');
const tree = path.join(main, '.claude', 'worktrees', 'one');
const bin = put('main/node_modules/@typescript/native/bin/tsc', 'console.log("ran", process.argv.slice(2).join(" ")); process.exitCode = 3;');
put('main/node_modules/@typescript/native/package.json', '{"name":"@typescript/native","exports":{"./package.json":"./package.json"}}');
put('main/.claude/worktrees/one/.git', `gitdir: ${main.replace(/\\/g, '/')}/.git/worktrees/one\n`);
put('main/.claude/worktrees/one/package.json', '{}');
const script = put('main/.claude/worktrees/one/scripts/tool-path.mjs', fs.readFileSync('scripts/tool-path.mjs', 'utf8'));
const outside = path.join(dir, 'outside');
put('outside/.git', `gitdir: ${main.replace(/\\/g, '/')}/.git/worktrees/two\n`);

describe('tool-path', () => {
  it('finds a tool of the main checkout from a worktree without node_modules', () => {
    expect(fs.existsSync(path.join(tree, 'node_modules'))).toBe(false);
    expect(fs.realpathSync(toolPath('tsc', tree))).toBe(fs.realpathSync(bin));
  });
  it('runs it there with its arguments and passes on its exit code', () => {
    const r = spawnSync(process.execPath, [script, 'tsc', '--noEmit'], { cwd: tree, encoding: 'utf8' });
    expect(r.stdout).toContain('ran --noEmit');
    expect(r.status).toBe(3);
  });
  it('names the main checkout of a worktree, and none for a normal one', () => {
    expect(mainCheckout(tree)).toBe(path.resolve(main));
    expect(mainCheckout(main)).toBeNull();
  });
  it('says where to make a worktree that cannot find the packages', () => {
    expect(() => toolPath('tsc', outside)).toThrow(/make it in .*worktrees/);
  });
});

it('no script of package.json names a path below node_modules', () => {
  const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };
  expect(Object.entries(scripts).filter(([, s]) => s.includes('node_modules/'))).toEqual([]);
});
