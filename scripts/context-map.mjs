#!/usr/bin/env node
/**
 * Keeps `context-map.json` complete between two Personas scans. The scan writes the file and lists every file by name, so a new one is off the
 * map until the next scan, and so are the scans and briefs built from it. This adds it in the form the scan uses; nothing else is touched.
 * It sees a new file once it is staged (`git add`).
 *
 *   npm run map                                  what is missing or gone; exit 1 when there is something
 *   npm run map -- --fill                        a missing file joins the context that clearly owns its folder; gone files leave
 *   npm run map -- --to <context> <file>...      put existing files in a context by name before or after staging
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ownerOf } from './brief.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), FILE = path.join(ROOT, 'context-map.json');
const SOURCE = /\.(tsx?|mjs|cjs|jsx?|css|py)$/, TEST = /__tests__|\.test\.|\.spec\.|\/tests?\//;

/**
 * `missing`: tracked source files (tests aside) in no context, each with the context it joins (`to`), or the nearest one when
 * its folder is shared and somebody has to say (`near`); `gone`: listed files that are not there.
 * @param {{ contexts: { name: string, file_paths: string[] }[] }} map @param {string[]} files
 * @param {(file: string) => boolean} [exists] A mapped file may exist before it is added to the index.
 */
export function gapsOf(map, files, exists = () => false) {
  const all = new Set(files), listed = new Set(map.contexts.flatMap((c) => c.file_paths));
  const under = (f) => { for (let p = f; p !== '.' && p !== '/'; p = path.posix.dirname(p)) if (listed.has(p)) return true; return false; };
  return {
    missing: files.filter((f) => SOURCE.test(f) && !TEST.test(f) && !under(f)).map((file) => { const o = ownerOf(map.contexts, file); return { file, near: o?.context.name, ...(o?.clear ? { to: o.context.name } : {}) }; }),
    gone: [...listed].filter((f) => !all.has(f) && !exists(f) && !files.some((t) => t.startsWith(`${f}/`))),
  };
}

/** The map with files put in contexts and gone files taken out. Lists stay sorted, so two sessions that add files seldom collide. */
export function withFiles(map, put, gone = []) {
  const out = new Set([...gone, ...put.map((p) => p.file)]);
  const contexts = map.contexts.map((c) => {
    const kept = c.file_paths.filter((f) => !out.has(f)), added = put.filter((p) => p.to === c.name).map((p) => p.file);
    return kept.length === c.file_paths.length && !added.length ? c : { ...c, file_paths: [...kept, ...added].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) };
  });
  return { ...map, contexts, stats: { ...map.stats, files: contexts.reduce((n, c) => n + c.file_paths.length, 0) } };
}

/** Tracked and staged files. Not the untracked ones: in the shared checkout those may be another session's work in progress. */
export const filesOf = (root = ROOT) => [...new Set(execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true }).split('\0'))]
  .filter((f) => f && fs.existsSync(path.join(root, f)));

function main(args) {
  const text = fs.readFileSync(FILE, 'utf8'), map = JSON.parse(text), save = (m) => {
    const json = `${JSON.stringify(m, null, 2)}${/\n$/.test(text) ? '\n' : ''}`;
    fs.writeFileSync(FILE, text.includes('\r\n') ? json.replace(/\n/g, '\r\n') : json);
  };
  const { missing, gone } = gapsOf(map, filesOf(), (f) => fs.existsSync(path.join(ROOT, f)));
  if (args[0] === '--to') {
    const [, to, ...files] = args;
    if (!map.contexts.some((c) => c.name === to)) throw new Error(`no context ${to}: one of ${map.contexts.map((c) => c.name).join(', ')}`);
    const wrong = files.filter((f) => !fs.existsSync(path.join(ROOT, f)));
    if (!files.length || wrong.length) throw new Error(wrong.length ? `not there: ${wrong.join(', ')}` : 'name the files');
    save(withFiles(map, files.map((file) => ({ file: file.replaceAll('\\', '/'), to }))));
    return `${files.length} in ${to}`;
  }
  const homeless = missing.filter((m) => !m.to), found = missing.filter((m) => m.to);
  const list = [...found.map((m) => `${m.file}  -> ${m.to}`), ...homeless.map((m) => `${m.file}  shared folder${m.near ? `, nearest is ${m.near}` : ''}: npm run map -- --to <context> ${m.file}`)];
  if (args[0] === '--fill') {
    if (found.length || gone.length) save(withFiles(map, found, gone));
    if (homeless.length) process.exitCode = 1;
    return [`added ${found.length}, removed ${gone.length}`, ...list].join('\n');
  }
  if (args.length) throw new Error('usage: npm run map -- [--fill | --to <context> <file>...]');
  if (!missing.length && !gone.length) return 'every source file is in a context';
  process.exitCode = 1;
  return [`${missing.length} files are in no context, ${gone.length} listed files are gone. Fix: npm run map -- --fill`, ...list, ...gone.map((f) => `${f}  gone`)].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(main(process.argv.slice(2))); } catch (e) { console.error(`map: ${e.message}`); process.exitCode = 2; }
}
