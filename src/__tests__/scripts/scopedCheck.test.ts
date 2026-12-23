// @vitest-environment node
/** scripts/scoped-check.mjs: the gate must be red when a tool it leans on did not run. Commands are stand-ins. */
import { describe, expect, it } from 'vitest';
import { scopedCheck } from '../../../scripts/scoped-check.mjs';

type Result = { status: number | null; stdout: string; stderr?: string };
type Stub = Partial<Record<'tsc' | 'diff' | 'untracked' | 'eslint' | 'vitest' | 'memory', Result>>;
const OK: Result = { status: 0, stdout: '' };
function check(stub: Stub = {}): { code: number; text: string; ran: Record<string, string[]> } {
  const ran: Record<string, string[]> = {};
  const lines: string[] = [];
  const code = scopedCheck({
    run: (name: string, args: string[]) => { ran[name] = args; return stub[name as keyof Stub] ?? OK; },
    log: (l: string) => { lines.push(l); },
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
  it('lints and tests changed and new files, a space in a name included', () => {
    const { ran } = check({
      diff: { status: 0, stdout: 'src/lib/a.ts\ndocs/x.md\nscripts/tool.mjs\n' },
      untracked: { status: 0, stdout: 'src/lib/new file.ts\nsrc/__tests__/lib/new.test.ts\n' },
    });
    expect(ran.eslint).toEqual(['src/lib/a.ts', 'scripts/tool.mjs', 'src/lib/new file.ts', 'src/__tests__/lib/new.test.ts']);
    expect(ran.vitest).toEqual(['src/__tests__/lib/new.test.ts']);
  });
  it.each(['eslint', 'vitest', 'memory'] as const)('is red when %s failed', (name) => {
    const r = check({ diff: { status: 0, stdout: 'src/__tests__/lib/a.test.ts\n' }, [name]: { status: 1, stdout: '' } });
    expect(r.code).toBe(1);
  });
});
