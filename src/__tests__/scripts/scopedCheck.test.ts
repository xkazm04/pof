// @vitest-environment node
/** scripts/scoped-check.mjs: the gate must be red when a tool it leans on did not run. Commands are stand-ins. */
import { describe, expect, it } from 'vitest';
import { scopedCheck } from '../../../scripts/scoped-check.mjs';

type Result = { status: number | null; stdout: string; stderr?: string };
type Stub = Partial<Record<'tsc' | 'diff' | 'untracked' | 'eslint' | 'related' | 'suite' | 'vitest' | 'memory', Result>>;
const OK: Result = { status: 0, stdout: '' };
function check(stub: Stub = {}): { code: number; text: string; ran: Record<string, string[]> } {
  const ran: Record<string, string[]> = {};
  const lines: string[] = [];
  const code = scopedCheck({
    run: (name: string, args: string[]) => { ran[name] = args; return stub[name as keyof Stub] ?? OK; },
    log: (l: string) => { lines.push(l); },
    read: (f: string) => { if (f.includes('gone')) throw new Error('ENOENT'); return f.includes('/walks') ? "readdirSync('src')" : f.includes('/names') ? "readFileSync('next.config.ts')" : 'expect(1).toBe(1)'; },
  });
  return { code, text: lines.join('\n'), ran };
}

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
  it('names a type error in any file, AssetInspector included', () => {
    const r = check({ tsc: { status: 2, stdout: 'src/components/AssetInspector.tsx(1,1): error TS2322: no\n' } });
    expect(r.code).toBe(1);
    expect(r.text).toContain('TS2322');
  });
  it('is red when git could not list the changed files', () => {
    expect(check({ diff: { status: 128, stdout: '', stderr: 'fatal: not a git repository' } }).code).toBe(1);
  });
  it('lints changed and new files, a space in a name included', () => {
    const { ran } = check({
      diff: { status: 0, stdout: 'src/lib/a.ts\ndocs/x.md\nscripts/tool.mjs\n' },
      untracked: { status: 0, stdout: 'src/lib/new file.ts\nsrc/__tests__/lib/new.test.ts\n' },
    });
    expect(ran.eslint).toEqual(['src/lib/a.ts', 'scripts/tool.mjs', 'src/lib/new file.ts', 'src/__tests__/lib/new.test.ts']);
  });

  const SUITE = ['far/away.test.ts', 'b.test.tsx', 'walks.test.ts', 'gone.test.ts', ...Array.from({ length: 8 }, (_, i) => `other${i}.test.ts`)].map((f) => `src/__tests__/${f}`);
  const changedSource: Stub = { diff: { status: 0, stdout: 'src/lib/a.ts\0' }, suite: { status: 0, stdout: ['src/lib/a.ts', ...SUITE].join('\0') } };
  it('a changed source file alone runs the tests that import it and those that read files', () => {
    const r = check({ ...changedSource, related: { status: 0, stdout: '[node] src/__tests__/far/away.test.ts\r\n[dom] src/__tests__/b.test.tsx\n' } });
    expect(r.ran.vitest).toEqual(['src/__tests__/far/away.test.ts', 'src/__tests__/b.test.tsx', 'src/__tests__/walks.test.ts']);
    expect(r.text).toContain('3 test files: 2 related, 1 that read files');
  });
  it('runs a test that names a changed file without importing it', () => {
    const r = check({ diff: { status: 0, stdout: 'next.config.ts\0src/app/route.ts\0' }, suite: { status: 0, stdout: [...SUITE, 'src/__tests__/names.test.ts'].join('\0') } });
    expect(r.ran.vitest).toEqual(['src/__tests__/walks.test.ts', 'src/__tests__/names.test.ts']);
  });
  it('runs the whole suite when a third of it is related', () => {
    const r = check({ ...changedSource, related: { status: 0, stdout: SUITE.slice(4, 8).map((f) => `[node] ${f}`).join('\n') } });
    expect(r.ran.vitest).toEqual([]);
    expect(r.text).toContain('the whole suite');
  });
  it('runs no test for a document', () => {
    const r = check({ diff: { status: 0, stdout: 'docs/x.md\0' } });
    expect(r.code).toBe(0);
    expect(r.ran.vitest).toBeUndefined();
  });
  it.each(['eslint', 'related', 'suite', 'vitest', 'memory'] as const)('is red when %s failed', (name) => {
    const r = check({ diff: { status: 0, stdout: 'src/__tests__/lib/a.test.ts\n' }, [name]: { status: 1, stdout: '' } });
    expect(r.code).toBe(1);
  });
});
