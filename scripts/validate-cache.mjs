// When `npm run validate` may leave the standard/ tests out: only while everything they read is what it was at their
// last green run on this computer. The record is node_modules/.cache/pof-validate/standard-tests.green.json.
// In doubt they run: no record, a record of other content, a hash that can not be taken, an opt-in variable set.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { mainCheckout } from './tool-path.mjs';

/** What the standard tests read outside `standard/`. A test holds that no file there imports anything else. */
export const OUTSIDE = [
  'src/__tests__/helpers/run-folder.ts', // the vitest config's globalSetup
  'scripts/storage/scratch.mjs', // imported by it
  'scripts/tool-path.mjs', // starts vitest
  'package.json', 'package-lock.json', 'tsconfig.json', 'postcss.config.mjs',
];
/** Variables that switch on tests reading things no hash of ours covers: a GPU, a cooked world, a tool. */
const OPT_IN = /^(POF_TRIAL_|POOF_TRIAL_|POF_COOK_HEAVY|POF_UPDATE_|POF_RENDER_PERF)/;
/** Where trial-world looks for its showcase kits when `POOF_KITS_ROOT` is not set (`DEFAULT_KITS_ROOT`, held by a test). */
export const KITS_ROOT = 'C:/Users/kazda/kiro/poof-showcase/games';
/** Never read by a test: installed packages (the lockfile stands for them), git, and cargo's build folder. */
const SKIPPED = new Set(['node_modules', '.git', 'target']);

/** Every file under `dir`, by path from it, in one order. A folder that is not there has none. */
function filesUnder(dir, at = '') {
  if (!existsSync(join(dir, at))) return [];
  return readdirSync(join(dir, at), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((e) => {
    const rel = at ? `${at}/${e.name}` : e.name;
    if (e.isDirectory()) return SKIPPED.has(e.name) ? [] : filesUnder(dir, rel);
    return e.isFile() ? [rel] : [];
  });
}

/**
 * One hash of all of it, or null when the tests must run whatever happened before.
 * @param {string} root @param {{ env?: Record<string, string | undefined>, node?: string, command?: string }} [io]
 */
export function standardHash(root, { env = process.env, node = `${process.version} ${process.platform} ${process.arch}`, command = '' } = {}) {
  if (Object.keys(env).some((k) => OPT_IN.test(k) && env[k])) return null;
  try {
    const h = createHash('sha256');
    const add = (name, content) => h.update(`${name}\n${content === null ? -1 : content.length}\n`).update(content ?? '');
    const file = (name, path) => add(name, existsSync(path) ? readFileSync(path) : null);
    add('node', node);
    add('command', command);
    for (const key of Object.keys(env).filter((k) => /^(POF|POOF)_(?!TEST_RUN)/.test(k)).sort()) add(key, env[key] ?? '');
    for (const f of filesUnder(join(root, 'standard'))) file(`standard/${f}`, join(root, 'standard', f));
    for (const f of OUTSIDE) file(f, join(root, f));
    // What is installed can lag behind the lockfile. A worktree's packages are the main checkout's.
    file('installed', join(mainCheckout(root) ?? root, 'node_modules', '.package-lock.json'));
    const kits = env.POOF_KITS_ROOT ?? KITS_ROOT;
    add('kits', existsSync(kits) ? 'there' : null);
    for (const f of filesUnder(kits)) file(`kits/${f}`, join(kits, f));
    return h.digest('hex');
  } catch {
    return null;
  }
}

const two = (n) => String(n).padStart(2, '0');
const local = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;

/**
 * The record of one part's last green run. `hash()` before and after the run; a record is kept only when both agree.
 * @param {string} root @param {string} record the file, from the root @param {string} command
 * @param {{ env?: Record<string, string | undefined> }} [io]
 */
export function greenRecord(root, record, command, io = {}) {
  const at = join(root, record);
  return {
    hash: () => standardHash(root, { ...io, command }),
    /** When the same content was last green, as local time, or ''. */
    greenAt(hash) {
      try {
        const kept = JSON.parse(readFileSync(at, 'utf8'));
        return hash && kept.hash === hash ? local(new Date(kept.at)) : '';
      } catch {
        return '';
      }
    },
    /** Before a run: a run that is red or stopped leaves no record. */
    forget: () => rmSync(at, { force: true }),
    keep(hash, when = new Date()) {
      mkdirSync(dirname(at), { recursive: true });
      writeFileSync(at, JSON.stringify({ hash, at: when.toISOString() }));
    },
  };
}
