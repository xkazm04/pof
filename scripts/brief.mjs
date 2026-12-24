#!/usr/bin/env node
/**
 * What a session should know before it changes some files: the context they belong to, who uses them, their tests, where the documents
 * speak of them (with line numbers), and the lines of shared memory about that area. About 3k tokens, in place of 75k for the whole
 * `context-map.json` and `.claude/fleet-memory.md`.
 *
 *   npm run brief -- <file or folder>...        paths from the root of the repository; a file that is not made yet is fine
 *   npm run brief -- --area gtai [--area ue]    every shared-memory line of an area
 *   npm run brief -- --gone                     lines whose every file is gone, for a person to retire
 *
 * What it leaves out it counts, so nothing is hidden: ask for the area to read the rest.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = /\.(tsx?|mjs|cjs|jsx?)$/, TEST = /__tests__|\.test\.|\.spec\./;
const MEMORY_SHOWN = 12, LINE_SHOWN = 420, SECTIONS_SHOWN = 8, FILES_SHOWN = 8;

/** Words of a name that say nothing about which part it is. */
const PLAIN = new Set(['page', 'pages', 'part', 'parts', 'view', 'core', 'read', 'and', 'their', 'files', 'data', 'start', 'the']);
/** Folders every part has one in. */
const LAYERS = new Set(['lib', 'app', 'api', 'components', 'packages', 'src', 'tests', 'scripts']);
const words = (s) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !PLAIN.has(w));
const alike = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/**
 * The context that owns a path: the one that lists it, or a folder above it, else the one with most files in the nearest folder.
 * `clear`: it has two thirds of that folder or more, so a new file there is surely its own.
 */
export function ownerOf(contexts, file) {
  for (let p = file; p !== '.' && p !== '/'; p = path.posix.dirname(p)) {
    const has = contexts.find((c) => c.file_paths.includes(p));
    if (has) return { context: has, listed: true, clear: true };
  }
  for (let d = file; d !== '.' && d !== '/'; d = path.posix.dirname(d)) {
    const count = contexts.map((c) => [c.file_paths.filter((f) => f.startsWith(`${d}/`)).length, c]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]);
    if (count.length) return { context: count[0][1], listed: false, clear: count[0][0] * 3 >= 2 * count.reduce((n, [k]) => n + k, 0) };
  }
  return undefined;
}

/** The entries of shared memory, newest first. `paths`: the files and folders of this repository a line names. */
export function memoryLines(text) {
  return text.split(/\r?\n/).flatMap((l) => {
    const m = /^- \[([\d-]+)\] \[([^\]]+)\] ([A-Z]+):? (.*)$/.exec(l);
    return m ? [{ date: m[1], area: m[2], kind: m[3], text: m[4], paths: [...m[4].matchAll(/(?:src|scripts|docs|tools|standard|apps|e2e)\/[\w@[\]().-]+(?:\/[\w@[\]().-]+)*/g)].map((x) => x[0].replace(/[.)]+$/, '')) }] : [];
  }).reverse();
}

/** What a file gives to others: a line that says one of these names is about it. Short names are ordinary words. */
export const exported = (code) => [...code.matchAll(/^export (?:default )?(?:async )?(?:const|function|class|interface|type) (\w{6,})/gm)].map((m) => m[1]);

/** How much a line concerns the files: it names one or something it exports, it names their folder, or its area is theirs. 0 = not at all. */
export function concern(line, files, context, exports = []) {
  // Every route is a `route.ts`: such a name counts with its folder.
  const names = files.map((f) => (/^(?:index|route|page|layout)\./.test(path.posix.basename(f)) ? f.split('/').slice(-2).join('/') : path.posix.basename(f))), said = new Set(line.text.match(/\w{6,}/g));
  if (names.some((n) => n.includes('.') && line.text.includes(n)) || exports.some((n) => /[a-z][A-Z_]/.test(n) && said.has(n))) return 4;
  const dirs = files.map((f) => (path.posix.extname(f) ? path.posix.dirname(f) : f));
  if (line.paths.some((p) => dirs.some((d) => p === d || p.startsWith(`${d}/`) || (p.split('/').length > 2 && d.startsWith(`${p}/`))))) return 3;
  if (line.paths.some((p) => context?.file_paths.includes(p))) return 2;
  const about = [...(context ? words(context.name) : []), ...dirs.flatMap((d) => d.replace(/^src\/app\/api\/games\/\[gameId\]/, '').split('/').filter((x) => !x.startsWith('[')).flatMap(words))].filter((w) => !LAYERS.has(w));
  return words(line.area).some((a) => about.some((n) => alike(a, n))) ? 1 : 0;
}

/** The sections of a document as `{ from, to, title, text }`, from one heading to the next; a heading inside a code block is not one. */
export function sections(text) {
  const lines = text.split(/\r?\n/), out = [];
  let code = false;
  lines.forEach((l, i) => {
    if (l.startsWith('```')) code = !code;
    if (!code && /^#{1,4} /.test(l)) { if (out.length) out.at(-1).to = i; out.push({ from: i + 1, to: lines.length, title: l.replace(/^#+ /, '') }); }
  });
  return out.map((s) => ({ ...s, text: lines.slice(s.from - 1, s.to).join('\n') }));
}

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true }).split('\n').filter(Boolean);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}\u2026` : s);
const some = (list, n) => `${list.slice(0, n).join(', ')}${list.length > n ? ` and ${list.length - n} more` : ''}`;

function main(args) {
  const areas = [], given = [];
  for (let i = 0; i < args.length; i++) if (args[i] === '--area') areas.push(args[++i]); else if (args[i] !== '--gone') given.push(args[i]);
  const memory = memoryLines(read('.claude/fleet-memory.md')), gone = (l) => l.paths.length > 0 && l.paths.every((p) => !fs.existsSync(path.join(ROOT, p)));
  if (!memory.length) throw new Error('no entry of .claude/fleet-memory.md could be read');
  const show = (l) => `- [${l.date}] [${l.area}] ${l.kind}: ${l.text}`;
  if (args.includes('--gone')) return memory.filter(gone).map(show).join('\n');
  if (areas.length) return memory.filter((l) => areas.some((a) => l.area === a || l.area.startsWith(`${a}/`))).map(show).join('\n') || `no line of ${areas.join(', ')}`;
  const files = given.map((f) => path.relative(ROOT, path.resolve(ROOT, f)).replaceAll('\\', '/'));
  const out = files.find((f) => f === '' || f.startsWith('..'));
  if (!files.length || given.some((g) => g.startsWith('--')) || out !== undefined) throw new Error('usage: npm run brief -- <file or folder in this repository>... | --area <area> | --gone');

  const contexts = JSON.parse(read('context-map.json')).contexts, tracked = git('ls-files'), say = [];
  const owners = new Map();
  for (const f of files) { const o = ownerOf(contexts, f); if (o) owners.set(o.context, [...(owners.get(o.context) ?? []), o.listed || !tracked.includes(f) ? f : `${f} (not in the map yet)`]); else say.push(`No context owns ${f}.`); }
  for (const [c, its] of owners) say.push(`## Context ${c.name} (${c.group}), for ${its.join(', ')}\n${c.description}\nStart at: ${(c.entry_points ?? []).join(', ') || 'no entry point named'}. ${c.file_paths.length} files.`);

  // Who imports it and which tests reach it directly: by the last two parts of its path, as every import here is written.
  const under = (f) => tracked.filter((t) => t === f || t.startsWith(`${f}/`)), changed = files.flatMap(under).filter((f) => SOURCE.test(f) && !TEST.test(f));
  if (changed.length && changed.length <= 60) {
    const keys = changed.map((f) => [f, path.posix.join(path.posix.dirname(f), path.posix.basename(f).replace(/\.\w+$/, '')).replace(/\/index$/, '')]);
    const users = [], tests = [];
    for (const t of tracked) {
      if (!SOURCE.test(t) || changed.includes(t) || !fs.existsSync(path.join(ROOT, t))) continue;
      const code = read(t), hit = keys.some(([f, k]) => code.includes(f) || [...code.matchAll(/(?:from|import\(|mock\()\s*['"]([^'"]+)['"]/g)].some(([, s]) => (s.startsWith('@/') ? `src/${s.slice(2)}` : s.startsWith('.') ? path.posix.join(path.posix.dirname(t), s) : '').replace(/\.\w+$/, '').replace(/\/index$/, '') === k));
      if (hit) (TEST.test(t) ? tests : users).push(t);
    }
    say.push(`## Used by\n${users.length ? some(users, FILES_SHOWN) : 'nothing imports it'}\nTests: ${tests.length ? some(tests, FILES_SHOWN) : 'none imports it'}. Before a commit: npm run check:scoped`);
  } else if (changed.length) say.push(`## Used by\n${changed.length} files: name fewer to see who imports them.`);

  const marks = files.flatMap((f) => {
    const base = path.posix.basename(f), dir = path.posix.dirname(f);
    return [[f, 6], ...(base.includes('.') ? [[base, 5]] : []), ...(dir.split('/').length > 2 ? [[dir, 2]] : [])];
  });
  const found = tracked.filter((f) => /^docs\/(architecture|agents)\/.*\.md$|^\.claude\/CLAUDE\.md$/.test(f)).flatMap((doc) => sections(read(doc)).map((s) => ({ doc, ...s, score: marks.reduce((n, [m, w]) => n + (s.text.includes(m) ? w : 0), 0) })))
    .filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.text.length - b.text.length);
  say.push(`## Documents\n${found.length ? found.slice(0, SECTIONS_SHOWN).map((s) => `${s.doc}:${s.from}-${s.to}  ${s.title}`).join('\n') : 'No section names these files. docs/README.md is the map.'}${found.length > SECTIONS_SHOWN ? `\n${found.length - SECTIONS_SHOWN} more sections name their folder.` : ''}`);

  const gives = changed.length <= 10 ? changed.flatMap((f) => exported(read(f))) : [];
  const about = [...owners.keys()], scored = memory.map((l) => ({ l, n: Math.max(0, ...(about.length ? about : [undefined]).map((c) => concern(l, files, c, gives))) })).filter((x) => x.n > 0);
  const live = scored.filter((x) => !gone(x.l)).sort((a, b) => b.n - a.n || Number(a.l.kind === 'DELIVERED') - Number(b.l.kind === 'DELIVERED'));
  const rest = live.slice(MEMORY_SHOWN), dead = scored.length - live.length;
  say.push(`## Shared memory (follow a CONVENTION; do not contradict a DECISION without saying so)\n${live.slice(0, MEMORY_SHOWN).map((x) => cut(show(x.l), LINE_SHOWN)).join('\n') || 'No line is about this area.'}`
    + `${rest.length ? `\n${rest.length} more: npm run brief -- ${[...new Set(rest.map((x) => x.l.area))].slice(0, 6).map((a) => `--area ${a}`).join(' ')}` : ''}${dead ? `\n${dead} left out: every file they name is gone.` : ''}`);
  return say.join('\n\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(main(process.argv.slice(2))); } catch (e) { console.error(`brief: ${e.message}`); process.exitCode = 2; }
}
