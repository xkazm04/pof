#!/usr/bin/env node
/**
 * The static numbers of the `com.xkazm04.agent-dx` lens (`.claude/lens-scan/lenses/agent-dx.manifest.json`), per context of
 * `context-map.json`: one JSON array of `{ feature, lens, metric, value, unit, method, evidence, commit_sha }` for
 * `store.mjs measure --json`. It reads tracked files only and writes nothing. A token is counted as four bytes.
 *
 *   node scripts/perf/agent-cost.mjs [--features a,b] > rows.json
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const i = process.argv.indexOf('--features'), only = i < 0 ? null : process.argv[i + 1].split(',');
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const sha = git('rev-parse', 'HEAD'), LENS = 'com.xkazm04.agent-dx';
const SOURCE = /\.(tsx?|mjs|cjs|jsx?|css|py)$/, TEST = /__tests__|\.test\.|\.spec\.|\/tests?\//, LARGE = 400;
/** What loads by itself. Since 2026-12-24 CLAUDE.md sends a session to `npm run brief` and no longer to the whole shared memory and map (73k). */
const BRIEF = ['CLAUDE.md', '.claude/CLAUDE.md'];
/** The mean size of a brief, over the first entry point of every context. */
const briefBytes = () => {
  const at = contexts.map((c) => c.entry_points?.[0]).filter((p) => p && fs.existsSync(p));
  return at.reduce((n, p) => n + Buffer.byteLength(execFileSync(process.execPath, ['scripts/brief.mjs', p], { encoding: 'utf8' })), 0) / at.length;
};
const tracked = git('ls-files').split('\n'), contexts = JSON.parse(fs.readFileSync('context-map.json', 'utf8')).contexts;
const listed = new Set(contexts.flatMap((c) => c.file_paths ?? []));
const covered = (f) => { for (let p = f; p !== '.'; p = path.posix.dirname(p)) if (listed.has(p)) return true; return false; };
const expand = (p) => (tracked.includes(p) ? [p] : tracked.filter((f) => f.startsWith(`${p}/`)));

/** An unlisted file joins the context that owns most files of its folder, or of the nearest folder above that has any. */
const owners = new Map();
for (const c of contexts) for (const p of c.file_paths ?? []) for (let d = path.posix.dirname(p); d !== '.'; d = path.posix.dirname(d)) {
  const m = owners.get(d) ?? new Map(); m.set(c.name, (m.get(c.name) ?? 0) + 1); owners.set(d, m);
}
const ownerOf = (f) => { for (let d = path.posix.dirname(f); d !== '.'; d = path.posix.dirname(d)) if (owners.has(d)) return [...owners.get(d)].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]; return null; };
const off = new Map();
for (const f of tracked) if (SOURCE.test(f) && !TEST.test(f) && !covered(f)) { const o = ownerOf(f); if (o) off.set(o, [...(off.get(o) ?? []), f]); }

const rows = [], say = (feature, metric, value, unit, evidence) => rows.push({ feature, lens: LENS, metric, value, unit, method: 'static', evidence, commit_sha: sha });
for (const c of contexts) {
  if (only && !only.includes(c.name)) continue;
  const files = [...new Set((c.file_paths ?? []).flatMap(expand))].filter((f) => SOURCE.test(f) && !TEST.test(f) && fs.existsSync(f));
  if (!files.length) continue;
  const text = files.map((f) => fs.readFileSync(f, 'utf8')), large = files.filter((_, n) => text[n].split('\n').length > LARGE), lost = off.get(c.name) ?? [];
  say(c.name, 'taskTokensK', Number((text.reduce((n, t) => n + Buffer.byteLength(t), 0) / 4000).toFixed(1)), 'k tokens', `scripts/perf/agent-cost.mjs: bytes of ${files.length} source files / 4000`);
  say(c.name, 'largeFiles', large.length, 'files', large.length ? `over ${LARGE} lines: ${large.slice(0, 6).join(', ')}` : `scripts/perf/agent-cost.mjs: none of ${files.length} files is over ${LARGE} lines`);
  say(c.name, 'unmappedFiles', lost.length, 'files', lost.length ? `not in context-map.json: ${lost.slice(0, 5).join(', ')}${lost.length > 5 ? ` and ${lost.length - 5} more` : ''}` : 'scripts/perf/agent-cost.mjs: every file of its folders is listed');
  if (c.name === 'tests-and-tooling') {
    const rules = fs.existsSync('.claude/rules') ? fs.readdirSync('.claude/rules').map((f) => `.claude/rules/${f}`) : [], brief = [...BRIEF, ...rules], one = briefBytes();
    say(c.name, 'briefTokensK', Number(((brief.reduce((n, f) => n + fs.statSync(f).size, 0) + one) / 4000).toFixed(1)), 'k tokens', `bytes / 4000 of ${brief.map((f) => `${f} (${Math.round(fs.statSync(f).size / 4000)}k)`).join(', ')} and one brief (${(one / 4000).toFixed(1)}k, mean of all contexts)`);
  }
}
console.log(JSON.stringify(rows, null, 1));
