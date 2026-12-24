// Where a development tool is, from any checkout. A git worktree under `.claude/worktrees/` has no `node_modules` of its own and must
// not link one (`.claude/fleet-memory.md`, 2026-12-18): Node finds the packages in the main checkout around it, a fixed path does not.
//   node scripts/tool-path.mjs tsc --noEmit      runs TypeScript 7 (a plain `tsc` could be another one that is on the PATH)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** name -> [package, its program]. The package file is what we ask Node for: a package may not export its program. */
const TOOLS = {
  tsc: ['@typescript/native', 'bin/tsc'],
  eslint: ['eslint', 'bin/eslint.js'],
  vitest: ['vitest', 'vitest.mjs'],
};

/** The program of a tool, as a path. Throws with what to do when the package is not installed around `from`. */
export function toolPath(/** @type {string} */ name, from = ROOT) {
  const [pkg, bin] = TOOLS[name] ?? [];
  if (!pkg) throw new Error(`unknown tool ${name}: one of ${Object.keys(TOOLS).join(', ')}`);
  try {
    return path.join(path.dirname(createRequire(path.join(from, 'package.json')).resolve(`${pkg}/package.json`)), bin);
  } catch {
    const main = mainCheckout(from);
    throw new Error(main
      ? `${pkg} is not found from ${from}. A worktree finds the packages only below the main checkout: make it in ${path.join(main, '.claude', 'worktrees')}, or run npm ci in it.`
      : `${pkg} is not installed in ${from}: run npm ci.`);
  }
}

/** The main checkout of the repository when `dir` is a git worktree, else null. In a worktree `.git` is a file that names it. */
export function mainCheckout(dir = ROOT) {
  let text;
  try { text = fs.readFileSync(path.join(dir, '.git'), 'utf8'); } catch { return null; }
  const m = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/][^\\/]+\s*$/m.exec(text);
  return m ? path.resolve(dir, m[1]) : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name = '', ...args] = process.argv.slice(2);
  try {
    const r = spawnSync(process.execPath, [toolPath(name), ...args], { stdio: 'inherit', windowsHide: true });
    if (r.error) throw r.error;
    process.exitCode = r.status ?? 1;
  } catch (e) {
    console.error(`tool-path: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}
