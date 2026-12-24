// @vitest-environment node
/** scripts/type-baseline.mjs: the copy it type checks, and that removing it can not reach anything else. */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { copyTree, removeTree } from '../../../scripts/type-baseline.mjs';
import { makeTempDir, trackTempDir } from '../helpers/temp-dirs';

function repo(): string {
  const root = makeTempDir('pof-baseline-src-');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args], { cwd: root, windowsHide: true });
  const write = (file: string, text: string) => { fs.mkdirSync(path.join(root, path.dirname(file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };
  write('.gitignore', 'node_modules/\n');
  write('src/mine.ts', 'committed');
  write('src/theirs.ts', 'committed');
  write('node_modules/keep/index.js', 'keep me');
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'first');
  write('src/mine.ts', 'my change');
  write('src/theirs.ts', 'their change');
  write('src/added.ts', 'my new file');
  return root;
}

describe('the baseline copy', () => {
  it('holds my files as HEAD has them and the others as they are, and removing it leaves node_modules alone', () => {
    const root = repo();
    const dir = trackTempDir(copyTree(root, ['src/mine.ts', 'src/added.ts']));
    expect(fs.readFileSync(path.join(dir, 'src/mine.ts'), 'utf8')).toBe('committed');
    expect(fs.readFileSync(path.join(dir, 'src/theirs.ts'), 'utf8')).toBe('their change');
    expect(fs.existsSync(path.join(dir, 'src/added.ts'))).toBe(false);
    expect(fs.readFileSync(path.join(dir, 'node_modules/keep/index.js'), 'utf8')).toBe('keep me');
    removeTree(dir);
    expect(fs.existsSync(dir)).toBe(false);
    expect(fs.readFileSync(path.join(root, 'node_modules/keep/index.js'), 'utf8')).toBe('keep me');
  });

  it('refuses every folder it did not make', () => {
    const outside = makeTempDir('pof-baseline-not-');
    expect(() => removeTree(outside)).toThrow(/not a copy/);
    const named = makeTempDir('pof-scoped-unmarked-');
    expect(() => removeTree(named)).toThrow(/no mark/);
    expect(() => removeTree(process.cwd())).toThrow(/not a copy/);
    expect(fs.existsSync(outside) && fs.existsSync(named)).toBe(true);
  });
});
