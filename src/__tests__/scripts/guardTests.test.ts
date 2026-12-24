// @vitest-environment node
/** scripts/guard-tests.mjs: the quick check must run every test that reads the code, whatever files changed. */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { guardTests, listsFolders, testFiles, testsNaming } from '../../../scripts/guard-tests.mjs';
import { makeTempDir } from '../helpers/temp-dirs';

const ROOT = process.cwd();

/** A small repo of its own: `files` are path -> text. */
function repo(files: Record<string, string>): string {
  const root = makeTempDir('pof-guard-rule-');
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.join(root, path.dirname(file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  return root;
}

describe('the guard rule', () => {
  const walkers: [string, string][] = [
    ['readdirSync', "readdirSync('src/lib', { recursive: true })"],
    ['readdir', "await fs.promises.readdir(join(process.cwd(), 'src'))"],
    ['globSync', "globSync('src/**/*.ts')"],
    ['fs.glob', "fs.glob('**/*.ts', { cwd: 'src' }, done)"],
    ['opendirSync', "opendirSync('src')"],
    ['import.meta.glob', "import.meta.glob('../../**/*.ts')"],
    ['git ls-files', "execFileSync('git', ['ls-files', 'src'])"],
    ['ESLint over files', "await eslint.lintFiles(['src'])"],
  ];
  it.each(walkers)('takes a test that walks with %s', (_name, code) => {
    const root = repo({ 'src/__tests__/a.test.ts': code });
    expect(guardTests(root)).toEqual(['src/__tests__/a.test.ts']);
  });

  it('takes a test that walks through a helper or a script, however it imports it', () => {
    const root = repo({
      'src/__tests__/helpers/walk.ts': "export * from './deep';",
      'src/__tests__/helpers/deep.ts': 'export const all = (d: string) => readdirSync(d);',
      'src/__tests__/a.test.ts': "import { all } from './helpers/walk';",
      'src/__tests__/b.test.ts': "const m = await import('@/__tests__/helpers/deep');",
      'scripts/scan.mjs': 'export const scan = () => readdirSync("src");',
      'src/__tests__/c.test.ts': "import { scan } from '../../scripts/scan.mjs';",
      'src/__tests__/d.test.ts': "import { x } from '@/lib/walks';",
      'src/lib/walks.ts': 'export const x = () => readdirSync("x");',
    });
    expect(guardTests(root)).toEqual(['src/__tests__/a.test.ts', 'src/__tests__/b.test.ts', 'src/__tests__/c.test.ts']);
  });

  it('holds the guards this repo has today', () => {
    const guards = guardTests(ROOT);
    for (const known of [
      'a11y/legibility-floor-guard', 'a11y/motion-loop-guard', 'a11y/no-focus-outline-kill', 'api/cross-site-writes',
      'api/devices/every-route', 'api/route-exports', 'app/globals-css-no-dead-rules', 'components/floor/noNativeTitle',
      'components/ui/no-hand-rolled-dialog-scrim', 'infra/no-sub-budget-test-timeouts', 'infra/throwaway-db-names',
      'lib/core-database/add-columns-race', 'lib/db-containment', 'lib/floor/gates', 'lib/no-components-import',
      'lib/noRawControlBytes',
    ]) expect(guards).toContain(`src/__tests__/${known}.test.ts`);
  });

  it('leaves no test that itself lists a folder outside the set', () => {
    const guards = new Set(guardTests(ROOT));
    const missed = testFiles(ROOT).filter((f) => /readdir|opendir|globSync|\.glob\(|ls-files|lintFiles/.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))
      && !guards.has(f) && listsFolders(ROOT, f));
    expect(missed).toEqual([]);
    expect(guards.size).toBeLessThan(testFiles(ROOT).length / 4);
  });

  it('adds the tests that name a changed file it could not be imported by', () => {
    const root = repo({
      'src/__tests__/css.test.ts': "readFileSync(join(ROOT, 'src/app/globals.css'))",
      'src/__tests__/route.test.ts': "read('devices/route.ts')",
      'src/__tests__/other.test.ts': "read('story/route.ts')",
    });
    expect(testsNaming(root, ['src/app/globals.css'])).toEqual(['src/__tests__/css.test.ts']);
    expect(testsNaming(root, ['src/app/api/devices/route.ts'])).toEqual(['src/__tests__/route.test.ts']);
  });
});
