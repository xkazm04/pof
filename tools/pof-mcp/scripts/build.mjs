// Build the server beside `dist` and move the new files in one by one. A session may be starting from `dist` at any
// moment (.mcp.json points at dist/index.js), so the folder is never emptied: each file is replaced in one rename,
// index.js last, and only then are files the sources no longer make removed.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmdirSync, unlinkSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Every file under `dir`, relative to it. */
const filesIn = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(join(dir, f)).isFile()) : []);

/** Remove the folders under `dir` (and `dir`) that hold nothing. */
function dropEmpty(dir) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) dropEmpty(join(dir, e.name));
  if (!readdirSync(dir).length) rmdirSync(dir);
}

/** Move the files of `stage` over those of `dist`, then drop what `stage` did not have. */
export function swapIn(stage, dist) {
  const made = filesIn(stage).sort((a, b) => Number(a === 'index.js') - Number(b === 'index.js'));
  if (!made.length) throw new Error(`nothing was built in ${stage}: dist is left as it was`);
  for (const file of made) {
    mkdirSync(dirname(join(dist, file)), { recursive: true });
    renameSync(join(stage, file), join(dist, file));
  }
  const keep = new Set(made);
  for (const file of filesIn(dist)) if (!keep.has(file)) unlinkSync(join(dist, file));
  for (const e of readdirSync(dist, { withFileTypes: true })) if (e.isDirectory()) dropEmpty(join(dist, e.name));
}

/** Delete the files this run wrote to its own stage folder. */
function clear(stage) {
  for (const file of filesIn(stage)) unlinkSync(join(stage, file));
  dropEmpty(stage);
}

export function build() {
  const stage = join(PACKAGE, 'node_modules', '.cache', `dist-${process.pid}`);
  const r = spawnSync(process.execPath, [join(PACKAGE, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json', '--outDir', stage], { cwd: PACKAGE, stdio: 'inherit', windowsHide: true });
  try {
    if (r.status !== 0) return r.status ?? 1;
    swapIn(stage, join(PACKAGE, 'dist'));
    return 0;
  } finally {
    clear(stage);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(build());
