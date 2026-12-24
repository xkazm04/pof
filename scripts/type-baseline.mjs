// What TypeScript says about this tree with the given files put back as they are in HEAD. The scoped check asks it
// one thing: is an error in somebody else's file there without your change too?
//
// The tree is copied to a folder of its own in the temporary directory, with `node_modules` as a link. The link is
// taken off first when the folder is removed, so removing the copy can never reach the real packages.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { writeMarker, MARKER } from './storage/scratch.mjs';
import { mainCheckout } from './tool-path.mjs';

const PREFIX = 'pof-scoped-';
const TYPED = /\.(?:[cm]?[tj]sx?|json)$/;
/** tsconfig excludes these. */
const OUTSIDE = /^(tools|apps)\//;
/** Ignored by git and part of the type check. */
const GENERATED = ['next-env.d.ts', '.next/types', '.next/dev/types'];

/** The packages of a checkout: a worktree has none of its own and uses those of the main one. */
const packages = (root) => (existsSync(join(root, 'node_modules')) ? join(root, 'node_modules') : join(mainCheckout(root) ?? root, 'node_modules'));

const git = (root, args) => execFileSync('git', args, { cwd: root, maxBuffer: 256 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });

/** Make the copy. `files` are the caller's: each gets its HEAD text, and a file HEAD does not have is left out. */
export function copyTree(root, files) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), PREFIX)));
  writeMarker(dir, { owner: 'scripts/type-baseline.mjs', purpose: 'a copy of the tree for one type check', ttlDays: 1 });
  const mine = new Set(files);
  const listed = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).toString('utf8').split('\0');
  const put = (file) => mkdirSync(dirname(join(dir, file)), { recursive: true });
  for (const file of listed) {
    if (!TYPED.test(file) || OUTSIDE.test(file) || mine.has(file) || !existsSync(join(root, file))) continue;
    put(file);
    copyFileSync(join(root, file), join(dir, file));
  }
  for (const file of files) {
    if (!TYPED.test(file)) continue;
    let text;
    try { text = git(root, ['show', `HEAD:${file}`]); } catch { continue; }
    put(file);
    writeFileSync(join(dir, file), text);
  }
  for (const entry of GENERATED) if (existsSync(join(root, entry))) { put(entry); cpSync(join(root, entry), join(dir, entry), { recursive: true }); }
  symlinkSync(packages(root), join(dir, 'node_modules'), 'junction');
  return dir;
}

/** Remove a copy made by `copyTree`, and nothing else: refuses a folder without its name and mark. */
export function removeTree(dir) {
  const real = realpathSync(dir);
  const home = realpathSync(tmpdir()) + sep;
  if (!real.startsWith(home) || !real.slice(home.length).startsWith(PREFIX) || real.slice(home.length).includes(sep)) throw new Error(`not a copy this script made: ${dir}`);
  if (!existsSync(join(real, MARKER)) || !readFileSync(join(real, MARKER), 'utf8').includes('scripts/type-baseline.mjs')) throw new Error(`no mark of this script in ${dir}`);
  const link = join(real, 'node_modules');
  if (lstatSync(link, { throwIfNoEntry: false })) {
    if (!lstatSync(link).isSymbolicLink()) throw new Error(`${link} is not a link: nothing removed`);
    unlinkSync(link);
  }
  if (lstatSync(link, { throwIfNoEntry: false })) throw new Error(`${link} could not be taken off: nothing removed`);
  rmSync(real, { recursive: true, force: true });
}

/** `{ ok, output, root }` of the type check of the copy, or `{ ok: false, reason }` when it could not be made. */
export function typeBaseline(root, files) {
  let dir;
  try {
    dir = copyTree(root, files);
    const r = spawnSync(process.execPath, [join(packages(root), '@typescript/native/bin/tsc'), '--noEmit', '--incremental', 'false', '-p', 'tsconfig.json'],
      { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
    const output = `${r.stdout ?? ''}${r.stderr ?? ''}`;
    if (r.status !== 0 && !/error TS\d+/.test(output)) return { ok: false, reason: output.trim() || `TypeScript did not run (exit ${r.status})` };
    return { ok: true, output, root: dir };
  } catch (e) {
    return { ok: false, reason: e.message };
  } finally {
    if (dir) try { removeTree(dir); } catch (e) { console.error(`type-baseline: the copy stays at ${dir}: ${e.message}`); }
  }
}
