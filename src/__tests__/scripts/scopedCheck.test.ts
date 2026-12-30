// @vitest-environment node
/** scripts/scoped-check.mjs: the gate must be red when a tool it leans on did not run. Commands are stand-ins. */
import { describe, expect, it } from 'vitest';
import { scopedCheck, typeErrors } from '../../../scripts/scoped-check.mjs';

type Result = { status: number | null; stdout: string; stderr?: string };
type Stub = Partial<Record<'tsc' | 'diff' | 'untracked' | 'eslint' | 'vitest' | 'memory', Result>>;
type Base = { ok: boolean; output?: string; root?: string; reason?: string };
const OK: Result = { status: 0, stdout: '' };

function check(stub: Stub = {}, { files = [] as string[], base = { ok: true, output: '' } as Base, later = undefined as Result | undefined } = {}) {
  const ran: Record<string, string[]> = {};
  const lines: string[] = [];
  let checks = 0;
  const code = scopedCheck({
    files,
    run: (name: string, args: string[]) => {
      ran[name] = args;
      if (name === 'tsc' && checks++ > 0 && later) return later;
      return stub[name as keyof Stub] ?? OK;
    },
    log: (l: string) => { lines.push(l); },
    exists: (f: string) => !f.startsWith('gone'),
    baseline: (mine: string[]) => { ran.baseline = mine; return base; },
    guards: () => ['src/__tests__/guard.test.ts'],
    naming: () => [],
  });
  return { code, text: lines.join('\n'), ran };
}

const error = (file: string, message = 'no') => `${file}(1,1): error TS2322: ${message}`;
const failed = (...errors: string[]): Result => ({ status: 2, stdout: `${errors.join('\n')}\n` });

describe('scoped-check', () => {
  it('is green when every tool ran clean', () => {
    expect(check().code).toBe(0);
  });
  it('is red when TypeScript failed without naming an error', () => {
    const r = check({ tsc: { status: 1, stdout: '', stderr: 'Cannot find module typescript' } });
    expect(r.code).toBe(1);
    expect(r.text).toContain('Cannot find module typescript');
  });
  it('is red when TypeScript never started', () => {
    expect(check({ tsc: { status: null, stdout: '' } }).code).toBe(1);
  });
  it('is red when git could not list the changed files', () => {
    expect(check({ diff: { status: 128, stdout: '', stderr: 'fatal: not a git repository' } }).code).toBe(1);
  });
  it('takes every uncommitted file without a list, and says which', () => {
    const r = check({
      diff: { status: 0, stdout: 'src/lib/a.ts\0docs/x.md\0scripts/tool.mjs\0' },
      untracked: { status: 0, stdout: 'src/lib/new file.ts\0' },
    });
    expect(r.ran.eslint).toEqual(['src/lib/a.ts', 'scripts/tool.mjs', 'src/lib/new file.ts']);
    expect(r.text).toContain('all 4 uncommitted file(s)');
    expect(r.text).toContain('  docs/x.md');
  });
  it('judges only the files named, and runs their tests and the guards', () => {
    const r = check({ diff: { status: 0, stdout: 'src/lib/theirs.ts\0' } }, { files: ['src\\lib\\a.ts', 'src/__tests__/a.test.ts'] });
    expect(r.ran.eslint).toEqual(['src/lib/a.ts', 'src/__tests__/a.test.ts']);
    expect(r.ran.vitest).toEqual(['src/lib/a.ts', 'src/__tests__/a.test.ts', 'src/__tests__/guard.test.ts']);
  });
  it('refuses a name that is no file and no deleted file', () => {
    expect(check({}, { files: ['gone.ts'] }).code).toBe(1);
    expect(check({ diff: { status: 0, stdout: 'gone.ts\0' } }, { files: ['gone.ts'] }).code).toBe(0);
  });
  it('names the check of a package of its own', () => {
    const r = check({}, { files: ['standard/packages/a/src/a.ts', 'tools/pof-mcp/src/index.ts', 'apps/marketplace/src/x.ts'] });
    expect(r.text).toContain('NOT CHECKED HERE, run it yourself: npm run check:standard');
    expect(r.text).toContain('npm run check:agents');
    expect(r.text).toContain('npm run check:marketplace');
    expect(r.ran.vitest).toEqual(['src/__tests__/guard.test.ts']);
  });
  it.each(['eslint', 'vitest', 'memory'] as const)('is red when %s failed, and still runs the other parts', (name) => {
    const r = check({ [name]: { status: 1, stdout: '' } }, { files: ['src/lib/a.ts'] });
    expect(r.code).toBe(1);
    expect(r.ran.memory).toBeDefined();
  });

  it('is red for a type error in a named file', () => {
    const r = check({ tsc: failed(error('src/a.ts')) }, { files: ['src/a.ts'] });
    expect(r.code).toBe(1);
    expect(r.text).toContain('type errors in your files');
    expect(r.ran.baseline).toBeUndefined();
  });
  it('passes a neighbour\'s type error that is there without the change, and says whose it is', () => {
    const r = check({ tsc: failed(error('src/theirs.ts')) }, { files: ['src/a.ts'], base: { ok: true, output: error('src/theirs.ts') } });
    expect(r.code).toBe(0);
    expect(r.ran.baseline).toEqual(['src/a.ts']);
    expect(r.text).toContain('in a file that is not yours');
  });
  it('fails an error elsewhere that is not there without the change', () => {
    const r = check({ tsc: failed(error('src/user.ts'), error('src/theirs.ts')) }, { files: ['src/a.ts'], base: { ok: true, output: error('src/theirs.ts') } });
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/your files cause elsewhere[^]*src\/user\.ts/);
  });
  it('fails and reports a TypeScript crash during the recheck', () => {
    const r = check({ tsc: failed(error('src/consumer.ts')) }, {
      files: ['src/lib/result.ts'],
      later: { status: 1, stdout: '', stderr: 'TypeScript ran out of memory' },
    });
    expect(r.code).toBe(1);
    expect(r.text).toContain('TypeScript ran out of memory');
  });
  it('drops an error the neighbour fixed between the two runs', () => {
    expect(check({ tsc: failed(error('src/theirs.ts')) }, { files: ['src/a.ts'], later: OK }).code).toBe(0);
  });
  it('fails, and says it can not tell, when the baseline could not be made', () => {
    const r = check({ tsc: failed(error('src/theirs.ts')) }, { files: ['src/a.ts'], base: { ok: false, reason: 'disk full' } });
    expect(r.code).toBe(1);
    expect(r.text).toContain('CAN NOT TELL whether these are yours (disk full)');
  });
  it('is red for an error of no file', () => {
    expect(check({ tsc: failed("error TS5023: Unknown compiler option 'x'.") }, { files: ['src/a.ts'] }).code).toBe(1);
  });
});

describe('typeErrors', () => {
  it('reads each error with its indented lines and takes the root out of the key', () => {
    const [one] = typeErrors(`src/a.ts(3,4): error TS2322: Type 'import("C:/repo/src/b").B' is wrong\n  and why`, 'C:/repo');
    const [two] = typeErrors(`src/a.ts(9,1): error TS2322: Type 'import("C:/tmp/copy/src/b").B' is wrong\n  and why`, 'C:/tmp/copy');
    expect(one.file).toBe('src/a.ts');
    expect(one.key).toBe(two.key);
    expect(one.text).toContain('and why');
  });
});
