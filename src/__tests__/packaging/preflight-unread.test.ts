/** A pre-flight check passes on what it read, and says so when it read nothing or not all. */
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runFastPreflight } from '@/lib/packaging/preflight-runner';

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

function project(uproject: string | null, sources: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'pof-preflight-')); made.push(dir);
  if (uproject !== null) writeFileSync(join(dir, 'PoF.uproject'), uproject);
  for (const [rel, text] of Object.entries(sources)) {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}
const audit = async (dir: string) => (await runFastPreflight(dir, 'PoF')).results.find((r) => r.id === 'with-editor-audit')!;
const MODULE = JSON.stringify({ Modules: [{ Name: 'PoF', Type: 'Runtime' }] });

describe('the editor-only code audit', () => {
  it.each([
    ['the project file is missing', null, {}, /PoF\.uproject/],
    ['the project file cannot be read as JSON', '{ nope', {}, /PoF\.uproject/],
    ['a module it lists has no source folder', MODULE, {}, /Source.PoF/],
  ])('does not pass when %s', async (_n, uproject, sources, named) => {
    const r = await audit(project(uproject, sources));
    expect(r.status).toBe('warn');
    expect(r.issues.join('\n')).toMatch(named);
  });

  it('does not pass when it stopped at the file limit', async () => {
    const many = Object.fromEntries(Array.from({ length: 401 }, (_, i) => [`Source/PoF/F${i}.h`, '']));
    const r = await audit(project(MODULE, many));
    expect(r.status).toBe('warn');
    expect(r.issues.join('\n')).toContain('400');
  });

  it('passes on sources it read, and on a project with no C++ module', async () => {
    expect((await audit(project(MODULE, { 'Source/PoF/A.cpp': 'int a;' }))).status).toBe('pass');
    expect((await audit(project('{}'))).status).toBe('pass');
  });

  it('still fails on a violation in a tree it could not read whole', async () => {
    const two = JSON.stringify({ Modules: [{ Name: 'PoF' }, { Name: 'Gone' }] });
    expect((await audit(project(two, { 'Source/PoF/A.cpp': 'GEditor->X();' }))).status).toBe('fail');
  });
});
