import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * A test that names its own database or folder (`POF_*` in `vi.hoisted`) by process id alone opens an older run's rows
 * when Windows hands the same id out again: `voice-gate` failed that way on 2026-12-24, with rows of the evening before.
 * The name also needs the start time. See docs/architecture/test-infrastructure.md, section 4.
 */
const ROOT = path.resolve(process.cwd(), 'src/__tests__');
const PID_ALONE = /process\.env\.POF_\w+\s*=\s*`[^`]*\$\{process\.pid\}(?!-\$\{(?:started|Date\.now\(\)|randomUUID\(\))\})[^`]*`/;

function testFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return testFiles(p);
    return /\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe('throwaway database names', () => {
  it('sees a name made of the process id alone, and passes one with the start time', () => {
    const name = (tail: string) => 'process.env.POF_DB_PATH = `${dir}/x-${process.pid}' + tail + '/pof.db`;';
    expect(PID_ALONE.test(name(''))).toBe(true);
    expect(PID_ALONE.test(name('-voice'))).toBe(true);
    expect(PID_ALONE.test(name('-${started}'))).toBe(false);
    expect(PID_ALONE.test(name('-${Date.now()}'))).toBe(false);
  });

  it('no test names its files by the process id alone', () => {
    const files = testFiles(ROOT);
    expect(files.length).toBeGreaterThan(300);
    const bad = files.filter((f) => path.basename(f) !== 'throwaway-db-names.test.ts' && PID_ALONE.test(fs.readFileSync(f, 'utf8')));
    expect(bad.map((f) => path.relative(ROOT, f))).toEqual([]);
  });
});
