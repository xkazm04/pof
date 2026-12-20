// Scratch-folder contract for everything Poof (or a lane it runs) creates outside a repo's tracked tree.
// A scratch folder carries `.poof-scratch.json`: who owns it, what it is for, and how long it lives after its newest
// file. `sweep.mjs` reads the markers across the workspace; folders without one (and without .git) are "unclaimed".
// Rules shared with gtai tools/storage/prune.mjs: never follow a link or junction, a `.keep` pins, dry run first.
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';

export const MARKER = '.poof-scratch.json';
export const DAY = 86400000;
const SKIP_DIRS = new Set(['.git', 'node_modules']);

/**
 * Write (or refresh) the marker in `dir`. ttlDays null = keep until a human removes it. Returns the marker.
 * @param {string} dir
 * @param {{ owner: string, purpose: string, ttlDays?: number | null, createdBy?: string }} opts
 */
export function writeMarker(dir, { owner, purpose, ttlDays = 7, createdBy = '' }) {
  if (!owner || !purpose) throw new Error('writeMarker: owner and purpose are required');
  if (ttlDays !== null && !(Number.isInteger(ttlDays) && ttlDays >= 1)) throw new Error('writeMarker: ttlDays is a whole number >= 1, or null');
  const prev = readMarker(dir);
  const marker = { schema: 1, owner, purpose, ttlDays, createdAt: prev.ok ? prev.marker.createdAt : new Date().toISOString(), createdBy };
  writeFileSync(join(dir, MARKER), `${JSON.stringify(marker, null, 2)}\n`);
  return marker;
}

/** {ok:true, marker} | {ok:false, reason}. A malformed marker is never treated as permission to delete. */
export function readMarker(dir) {
  const file = join(dir, MARKER);
  if (!existsSync(file)) return { ok: false, reason: 'no marker' };
  try {
    const m = JSON.parse(readFileSync(file, 'utf8'));
    if (m.schema !== 1 || typeof m.owner !== 'string' || typeof m.purpose !== 'string') return { ok: false, reason: 'malformed marker' };
    if (m.ttlDays !== null && !(Number.isInteger(m.ttlDays) && m.ttlDays >= 1)) return { ok: false, reason: 'malformed ttlDays' };
    return { ok: true, marker: m };
  } catch { return { ok: false, reason: 'unreadable marker' }; }
}

/** Walk `dir` without following links: {bytes, files, newestMs, links: [abs], gitDirs: [abs], keeps: [abs of .keep files]}. */
export function measure(dir) {
  const r = { bytes: 0, files: 0, newestMs: 0, links: [], gitDirs: [], keeps: [] };
  // Age reads working files only: git touches .git/ on every fetch, which would make every repo look fresh.
  const stack = [[dir, false]];
  while (stack.length) {
    const [d, inGit] = stack.pop();
    let names = [];
    try { names = readdirSync(d); } catch { continue; }
    for (const name of names) {
      const abs = join(d, name);
      let st;
      try { st = lstatSync(abs); } catch { continue; }
      if (st.isSymbolicLink()) { r.links.push(abs); continue; }
      if (st.isDirectory()) { if (name === '.git') r.gitDirs.push(abs); stack.push([abs, inGit || name === '.git']); continue; }
      if (st.isFile()) { if (name === '.keep') r.keeps.push(abs); r.files++; r.bytes += st.size; if (name !== MARKER && !inGit) r.newestMs = Math.max(r.newestMs, st.mtimeMs); }
    }
  }
  return r;
}

/** Folders holding a marker under `dir`, at most `depth` levels down, never through links, .git or node_modules. */
export function findMarkers(dir, depth = 4) {
  const found = [];
  const walk = (d, left) => {
    let names = [];
    try { names = readdirSync(d); } catch { return; }
    if (names.includes(MARKER)) { found.push(d); return; }
    if (left === 0) return;
    for (const name of names) {
      if (SKIP_DIRS.has(name)) continue;
      const abs = join(d, name);
      try { const st = lstatSync(abs); if (st.isDirectory() && !st.isSymbolicLink()) walk(abs, left - 1); } catch { /* gone */ }
    }
  };
  walk(dir, depth);
  return found;
}

/** Marked folders strictly below `dir` (its own marker ignored), same walk rules as findMarkers. */
export function findMarkersBelow(dir, depth = 4) {
  let names = [];
  try { names = readdirSync(dir); } catch { return []; }
  return names.filter((n) => !SKIP_DIRS.has(n)).flatMap((n) => {
    const abs = join(dir, n);
    try { const st = lstatSync(abs); return st.isDirectory() && !st.isSymbolicLink() ? findMarkers(abs, depth - 1) : []; } catch { return []; }
  });
}

/** Verdict for one marked folder: 'stale' or a 'kept: ...' reason. `m` is measure(dir). */
export function verdictFor(dir, marker, m, now) {
  if (m.keeps.length) return 'kept: pinned (.keep)';
  if (marker.ttlDays === null) return 'kept: no ttl (keep)';
  if (m.links.length) return 'kept: holds a link';
  if (m.gitDirs.length) return 'kept: holds a git repo';
  const newest = m.newestMs || Date.parse(marker.createdAt) || now;
  return now - newest >= marker.ttlDays * DAY ? 'stale' : 'kept: young';
}

/** The removal guard: a real (non-link) folder strictly inside `root`, holding a valid marker, no links, no .git. */
export function safeToRemove(root, abs) {
  try {
    if (lstatSync(abs).isSymbolicLink()) return { ok: false, reason: 'is a link' };
    const real = realpathSync(abs).toLowerCase();
    const top = realpathSync(root).toLowerCase();
    if (!real.startsWith(top + sep.toLowerCase()) && !real.startsWith(`${top}/`)) return { ok: false, reason: 'outside the workspace root' };
    if (!readMarker(abs).ok) return { ok: false, reason: 'no valid marker' };
    const m = measure(abs);
    if (m.keeps.length) return { ok: false, reason: `pinned (${relative(abs, m.keeps[0])})` };
    if (m.links.length) return { ok: false, reason: `holds a link (${relative(abs, m.links[0])})` };
    if (m.gitDirs.length) return { ok: false, reason: 'holds a git repo' };
    return { ok: true };
  } catch (e) { return { ok: false, reason: e.code ?? String(e) }; }
}

/**
 * Ring buffer for capture runs: keep the newest `keepNewest` child folders of `parent`, plus any holding a .keep and
 * any whose `<parent name>/<child>` is named in one of the `citedIn` text files. Refuses unless parent is named in
 * `allowParents` (default: shots, frames, captures), so a mistyped --out can never empty an unrelated folder.
 * Returns [{name, verdict}] where verdict is 'removed', 'kept: ...' or 'not removed: ...'.
 * @param {string} parent
 * @param {{ keepNewest?: number, citedIn?: string[], allowParents?: string[], apply?: boolean }} [opts]
 */
export function capRuns(parent, { keepNewest = 12, citedIn = [], allowParents = ['shots', 'frames', 'captures'], apply = true } = {}) {
  if (!allowParents.includes(basename(parent))) return [{ name: basename(parent), verdict: 'not removed: parent not a capture folder' }];
  let names = [];
  try { names = readdirSync(parent); } catch { return []; }
  const cited = citedIn.map((f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } }).join('\n');
  const dirs = names.map((name) => {
    const abs = join(parent, name);
    // Order by the newest FILE inside, not the folder's own mtime: adding a .keep or marker bumps the folder.
    try { const st = lstatSync(abs); return st.isDirectory() && !st.isSymbolicLink() ? { name, abs, mtimeMs: measure(abs).newestMs || st.mtimeMs } : null; } catch { return null; }
  }).filter(Boolean).sort((a, b) => b.mtimeMs - a.mtimeMs);
  const tag = basename(parent);
  return dirs.map((d, i) => {
    if (i < keepNewest) return { name: d.name, verdict: 'kept: newest' };
    if (existsSync(join(d.abs, '.keep'))) return { name: d.name, verdict: 'kept: pinned (.keep)' };
    if (cited.includes(`${tag}/${d.name}`)) return { name: d.name, verdict: 'kept: cited' };
    const m = measure(d.abs);
    if (m.links.length || m.gitDirs.length) return { name: d.name, verdict: 'not removed: holds a link or repo' };
    if (!apply) return { name: d.name, verdict: 'stale' };
    try { rmSync(d.abs, { recursive: true, force: false }); return { name: d.name, verdict: 'removed' }; } catch (e) { return { name: d.name, verdict: `not removed: ${e.code ?? e.message}` }; }
  });
}
