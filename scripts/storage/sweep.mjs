#!/usr/bin/env node
/* eslint-disable no-console -- a CLI: printing is its output */
// Workspace storage sweep: where the disk goes across the folder that holds pof (C:/Users/kazda/kiro by default).
//   node scripts/storage/sweep.mjs [--root <dir>] [--apply] [--strict] [--json] [--budget-gb N]
//   node scripts/storage/sweep.mjs --temp-leftovers [--apply] [--older-than-hours N]   (leftovers.mjs: the OS temp dir)
// Every top-level entry is one of:
//   scratch    holds .poof-scratch.json; 'stale' once its newest file is older than ttlDays (scratch.mjs verdictFor)
//   repo       holds .git; measured whole, and marked scratch folders inside it (<= 4 levels) are judged like scratch
//   unclaimed  neither: reported with size and age, NEVER removed; claim it with mark.mjs or delete it by hand
//   loose      top-level files (logs, stackdumps)
// --apply removes only stale marked folders that pass safeToRemove (no link, no .git, no .keep, inside root, read in
// full, no keep folder or younger claim below) and hold no file git tracks. Exit 1 when one could not be removed.
// Over budget (scratch + unclaimed > budgetGb): a WARN line; --strict turns it into exit 1. Exit 2 on usage or when
// config.json is there but unusable: the ignore list is in it, so a sweep without it would judge the wrong folders.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runLeftovers } from './leftovers.mjs';
import { DAY, findMarkersBelow, measure, readMarker, safeToRemove, verdictFor } from './scratch.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const USAGE = 'usage: node scripts/storage/sweep.mjs [--root <dir>] [--apply] [--strict] [--json] [--budget-gb N]\n       node scripts/storage/sweep.mjs --temp-leftovers [--apply] [--older-than-hours N]';
const gb = (b) => (b / 2 ** 30).toFixed(1);
const age = (ms) => (ms ? `${(ms / DAY).toFixed(1)} d` : 'n/a');

export function parseArgs(argv) {
  const o = { root: resolve(HERE, '..', '..', '..'), apply: false, strict: false, json: false, budgetGb: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--apply') o.apply = true;
    else if (a === '--strict') o.strict = true;
    else if (a === '--json') o.json = true;
    else if (a === '--root' && argv[i + 1]) o.root = resolve(argv[++i]);
    else if (a === '--budget-gb' && /^\d+$/.test(argv[i + 1] ?? '')) o.budgetGb = Number(argv[++i]);
    else return { error: `sweep: bad argument ${a}` };
  }
  return o;
}

/** {budgetGb, ignore}, or {error} when the file is there but cannot be used. No file means the defaults. */
function loadConfig(file) {
  if (!existsSync(file)) return { budgetGb: 50, ignore: [] };
  try {
    const c = JSON.parse(readFileSync(file, 'utf8'));
    const ignore = c.ignore ?? [];
    if (!Array.isArray(ignore) || ignore.some((n) => typeof n !== 'string')) return { error: `sweep: "ignore" in ${file} is not a list of names` };
    return { budgetGb: c.budgetGb ?? 50, ignore };
  } catch (e) { return { error: `sweep: cannot read ${file}: ${e.message}` }; }
}

/** The nearest folder above `dir` that holds .git, at any depth (the root itself may be the repo), or null. */
function repoAround(dir) {
  for (let d = dirname(dir); ; d = dirname(d)) {
    if (existsSync(join(d, '.git'))) return d;
    if (dirname(d) === d) return null;
  }
}

/** Tracked files under `rel` in the repo at `repo` (a marked folder there must hold none). */
function trackedUnder(repo, rel) {
  const r = spawnSync('git', ['--literal-pathspecs', '-C', repo, 'ls-files', '--', rel], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? r.stdout.split('\n').filter(Boolean).length : -1;
}

/** One judged scratch folder (top-level or nested). */
function judgeScratch(root, dir, now) {
  const mk = readMarker(dir);
  const m = measure(dir);
  const rel = relative(root, dir).split('\\').join('/');
  if (!mk.ok) return { kind: 'scratch', rel, abs: dir, bytes: m.bytes, ageMs: m.newestMs ? now - m.newestMs : 0, verdict: `kept: ${mk.reason}` };
  let verdict = verdictFor(dir, mk.marker, m, now);
  const repo = verdict === 'stale' ? repoAround(dir) : null;
  if (repo) {
    const n = trackedUnder(repo, relative(repo, dir));
    if (n !== 0) verdict = n < 0 ? 'kept: git unreadable' : 'kept: holds tracked files';
  }
  return { kind: 'scratch', rel, abs: dir, bytes: m.bytes, ageMs: m.newestMs ? now - m.newestMs : 0, owner: mk.marker.owner, purpose: mk.marker.purpose, ttlDays: mk.marker.ttlDays, verdict };
}

export function survey(root, { now = Date.now(), ignore = [] } = {}) {
  const rows = [];
  const loose = { kind: 'loose', rel: '(top-level files)', bytes: 0, count: 0, verdict: 'loose' };
  for (const name of readdirSync(root).sort()) {
    if (ignore.includes(name)) continue;
    const abs = join(root, name);
    let st;
    try { st = lstatSync(abs); } catch { continue; }
    if (st.isSymbolicLink()) { rows.push({ kind: 'link', rel: name, abs, bytes: 0, verdict: 'kept: a link, never followed' }); continue; }
    if (st.isFile()) { loose.bytes += st.size; loose.count++; continue; }
    if (!st.isDirectory()) continue;
    // Marked folders below this one are judged on their own, and their bytes leave the parent's total.
    const judgeBelow = () => findMarkersBelow(abs).map((d) => judgeScratch(root, d, now));
    const less = (bytes, nested) => bytes - nested.reduce((s, r) => s + r.bytes, 0);
    if (existsSync(join(abs, '.poof-scratch.json'))) {
      const top = judgeScratch(root, abs, now);
      // A keep folder (ttl null) may still hold expiring scratch below it. A ttl folder goes whole or not at all: its
      // verdict already names a claim inside it that still stands, so no descent.
      const nested = top.ttlDays === null ? judgeBelow() : [];
      rows.push({ ...top, bytes: less(top.bytes, nested) }, ...nested);
      continue;
    }
    const isRepo = existsSync(join(abs, '.git'));
    const m = measure(abs);
    const nested = judgeBelow();
    const ownRetention = isRepo && existsSync(join(abs, 'tools', 'storage', 'prune.mjs'));
    rows.push({ kind: isRepo ? 'repo' : 'unclaimed', rel: name, abs, bytes: less(m.bytes, nested), ageMs: m.newestMs ? now - m.newestMs : 0, ownRetention, verdict: isRepo ? 'repo' : 'unclaimed' });
    rows.push(...nested);
  }
  if (loose.count) rows.push(loose);
  return rows;
}

export function main(argv, { out = console.log, err = console.error, now = Date.now(), configFile = join(HERE, 'config.json') } = {}) {
  if (argv[0] === '--temp-leftovers') {
    const rest = argv.slice(1).join(' ');
    const asked = /^(--apply)?\s*(?:--older-than-hours ([1-9]\d*))?$/.exec(rest);
    if (!asked) { err(`sweep: bad argument ${rest}\n${USAGE}`); return 2; }
    return runLeftovers({ apply: Boolean(asked[1]), olderThanHours: Number(asked[2] ?? 24), out, now });
  }
  const o = parseArgs(argv);
  if (o.error) { err(`${o.error}\n${USAGE}`); return 2; }
  if (!existsSync(o.root)) { err(`sweep: no such root ${o.root}`); return 2; }
  const cfg = loadConfig(configFile);
  if (cfg.error) { err(cfg.error); return 2; }
  const budget = o.budgetGb ?? cfg.budgetGb;
  const rows = survey(o.root, { now, ignore: cfg.ignore });
  let freed = 0; let failed = 0;
  for (const r of rows) {
    if (!o.apply || r.verdict !== 'stale') continue;
    const g = safeToRemove(o.root, r.abs, now);
    if (!g.ok) { r.verdict = `not removed: ${g.reason}`; failed++; continue; }
    try { rmSync(r.abs, { recursive: true, force: false }); r.verdict = 'removed'; freed += r.bytes; } catch (e) { r.verdict = `not removed: ${e.code ?? e.message}`; failed++; }
  }
  const sum = (pred) => rows.filter(pred).reduce((s, r) => s + r.bytes, 0);
  // Keep folders count too: a keeper that grows without bound (an art lab) is exactly what the budget must see.
  const scratchLive = sum((r) => r.kind === 'scratch' && r.verdict !== 'removed');
  const unclaimed = sum((r) => r.kind === 'unclaimed');
  const stale = rows.filter((r) => r.verdict === 'stale');
  const over = scratchLive + unclaimed > budget * 2 ** 30;
  const code = failed || (o.strict && over) ? 1 : 0;
  const summary = { root: o.root, apply: o.apply, budgetGb: budget, scratchGb: +gb(scratchLive), unclaimedGb: +gb(unclaimed), staleCount: stale.length, staleGb: +gb(sum((r) => r.verdict === 'stale')), freedGb: +gb(freed), overBudget: over };
  if (o.json) { out(JSON.stringify({ summary, rows: rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'abs'))) }, null, 1)); return code; }
  for (const r of [...rows].sort((a, b) => b.bytes - a.bytes)) {
    const extra = r.kind === 'scratch' ? `  ${r.owner ?? '?'}: ${r.purpose ?? ''}` : r.ownRetention ? '  (has its own tools/storage/prune.mjs)' : r.count ? `  ${r.count} file(s)` : '';
    out(`sweep: ${r.kind.padEnd(9)} ${gb(r.bytes).padStart(6)} GB  ${age(r.ageMs).padStart(8)}  ${r.verdict.padEnd(24)} ${r.rel}${extra}`);
  }
  out(`sweep: ${o.apply ? 'DONE' : 'DRY RUN'}: scratch ${gb(scratchLive)} GB, unclaimed ${gb(unclaimed)} GB, budget ${budget} GB; `
    + `${stale.length} stale folder(s) ${summary.staleGb} GB${o.apply ? `; freed ${gb(freed)} GB` : '; --apply removes what is stale'}`
    + (over ? ' -- WARN OVER BUDGET: claim unclaimed folders (mark.mjs) or remove them' : ''));
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2)));
