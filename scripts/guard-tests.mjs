// Which tests the scoped check must run beside the ones that import the changed files.
//
// A guard reads the code instead of importing it, so `vitest related` never picks it. One rule finds them, and a new
// guard can not miss it: a test that lists a folder, itself or through a helper or script it imports, always runs.
// That takes in a few tests that list only their own temporary folder; they are cheap, a missed guard is not.
// A test that reads one file by its name (a config, a stylesheet) is picked up by that name instead.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

/** The files vitest.config.ts collects, and e2e. */
export const TEST_FILE = /^(src\/.*\.test\.tsx?|e2e\/.*\.test\.ts)$/;
/** Every way this repo (or Node) offers to list what is in a folder. */
const LISTS = /\b(?:readdir|readdirSync|opendir|opendirSync|globSync|lintFiles)\s*\(|\bfs(?:\.promises)?\.glob\s*\(|import\.meta\.glob|['"`]ls-files['"`]/;
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]((?:\.{1,2}\/|@\/__tests__\/)[^'"]+)['"]/g;
const EXTENSIONS = ['', '.ts', '.tsx', '.mjs', '.js', '.cjs', '/index.ts', '/index.mjs'];

/** Every test file under `root`, as paths from the root with forward slashes. */
export function testFiles(root) {
  return ['src', 'e2e'].flatMap((dir) => (existsSync(join(root, dir)) ? readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' }) : [])
    .map((f) => `${dir}/${f.split(sep).join('/')}`)).filter((f) => TEST_FILE.test(f)).sort();
}

/** The helpers and scripts a file imports. App code is not followed: a library that lists folders is not a guard. */
function helpersOf(root, file, source) {
  const found = [];
  for (const [, spec] of source.matchAll(IMPORT)) {
    const base = spec.startsWith('@/') ? join(root, 'src', spec.slice(2)) : resolve(root, dirname(file), spec);
    const hit = EXTENSIONS.map((e) => base + e).find((p) => existsSync(p) && statSync(p).isFile());
    const rel = hit?.slice(root.length + 1).split(sep).join('/');
    if (rel && (rel.startsWith('src/__tests__/') || rel.startsWith('scripts/'))) found.push(rel);
  }
  return found;
}

/** It lists only the folders it made itself, and half the suite imports it. */
const OWN_FOLDERS_ONLY = 'src/__tests__/helpers/temp-dirs.ts';

/** Does this test list a folder, itself or through what it imports? */
export function listsFolders(root, file, seen = new Set()) {
  if (seen.has(file) || file === OWN_FOLDERS_ONLY) return false;
  seen.add(file);
  const source = readFileSync(join(root, file), 'utf8');
  return LISTS.test(source) || helpersOf(root, file, source).some((h) => listsFolders(root, h, seen));
}

/** The guards: always run. */
export function guardTests(root) {
  return testFiles(root).filter((f) => listsFolders(root, f));
}

/** Tests whose text names one of these files (`globals.css`, `eslint.config.mjs`, `package.json`). */
export function testsNaming(root, files) {
  // A bare `index.ts` or `route.ts` names nothing; those are matched by their last two parts.
  const names = files.filter((f) => !TEST_FILE.test(f)).map((f) => {
    const parts = f.split('/');
    return /^(index|route|page|layout|types)\.\w+$/.test(parts.at(-1)) ? parts.slice(-2).join('/') : parts.at(-1);
  });
  if (!names.length) return [];
  return testFiles(root).filter((t) => {
    const source = readFileSync(join(root, t), 'utf8');
    return names.some((n) => ["'", '"', '`', '/'].some((q) => source.includes(`${q}${n}`)));
  });
}
