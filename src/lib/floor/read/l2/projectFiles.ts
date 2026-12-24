/**
 * Server-only: a game's project as `git` lists it: the tracked files and which of them name a word. `git` answers from
 * its index in tens of milliseconds where a walk of the tree takes seconds, and never lists build output. A game that
 * that is not a git checkout (or a machine without git) answers undefined, which a page shows as "not searched", never as
 * "none", with the reason (`notSearchable`). An answer stands while the checkout's index does (no clock), and the page that used it depends on that index.
 * A search for words also sees edits nobody has added yet, but only at the next change of the index. The list is read
 * with the page (tens of milliseconds, once per index); a search for words takes seconds on a large game and runs
 * outside it (`../measuring`), so one that fails is not asked again until the index changes.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { childRun } from '../childRun';
import { dependOn, dependOnFile, dependOnNow, fileStamp } from '../deps';
import { measured, type Measured } from '../measuring';

/** The index of the checkout `root` lies in (`.git` is a file in a worktree), or undefined when it lies in none. */
function indexOf(root: string): string | undefined {
  for (let dir = path.resolve(root); ; dir = path.dirname(dir)) {
    const at = path.join(dir, '.git');
    const st = fs.statSync(at, { throwIfNoEntry: false });
    if (st?.isDirectory()) return path.join(at, 'index');
    if (st) {
      const to = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(at, 'utf8'))?.[1];
      return to ? path.join(path.resolve(dir, to), 'index') : undefined;
    }
    if (dir === path.dirname(dir)) return undefined;
  }
}

/** Report the checkout's list of files as something this read depends on; its stamp, or undefined outside a checkout. */
export function dependOnProject(root: string): string | undefined {
  try {
    const index = indexOf(root);
    if (!index) return undefined;
    dependOnFile(index);
    return fileStamp(index);
  } catch { return undefined; }
}

/** Report which branches the checkout has, and the one it is on, as something this read depends on. */
export function dependOnBranches(root: string): void {
  let dir: string | undefined;
  try { const index = indexOf(root); dir = index && path.dirname(index); } catch { /* said below */ }
  // A linked worktree keeps its branches elsewhere.
  if (!dir || path.basename(dir) !== '.git') { dependOnNow('branches'); return; }
  for (const f of ['HEAD', 'refs/heads', 'packed-refs']) dependOnFile(path.join(dir, f));
}

/** Why the files of `root` can not be searched, in words a page shows; undefined when they can. */
export function notSearchable(root: string | null): string | undefined {
  if (!root) return 'Poof does not know the folder of this game.';
  try { fs.readdirSync(root); } catch { return 'The game folder could not be read.'; }
  dependOn(`checkout:${root}`, () => String(dependOnProject(root) !== undefined));
  if (dependOnProject(root) === undefined) return 'The game folder is not a git checkout, and Poof searches only what git lists.';
  if (projectFiles(root, ['*.poof-probe']) !== undefined) return undefined;
  try { execFileSync('git', ['--version'], { timeout: 8000, windowsHide: true, stdio: 'ignore' }); }
  catch { return 'Git was not found on this computer, so the files could not be listed.'; }
  return 'Git could not list the files of the game.';
}

const cache = new Map<string, { stamp: string; value: unknown }>();

/** A failure (git busy, too slow) is not remembered: the next read asks again. */
function remembered<T>(key: string, root: string, make: () => T | undefined): T | undefined {
  const stamp = dependOnProject(root);
  if (stamp === undefined) return undefined;
  const hit = cache.get(key);
  if (hit?.stamp === stamp) return hit.value as T;
  const value = make();
  if (cache.size > 400) cache.clear();
  if (value !== undefined) cache.set(key, { stamp, value });
  return value;
}

function git(root: string, args: string[]): string | undefined {
  try {
    return execFileSync('git', ['-C', root, '-c', 'core.quotepath=off', ...args], { encoding: 'utf8', timeout: 8000, windowsHide: true, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) {
    // `git grep` exits 1 when nothing matches: an answer, not a failure.
    return e instanceof Error && 'status' in e && e.status === 1 ? '' : undefined;
  }
}

/** Tracked files matching the pathspecs, relative to the root. */
export function projectFiles(root: string | null, specs: readonly string[]): string[] | undefined {
  if (!root) return undefined;
  return remembered(`ls|${root}|${specs.join(' ')}`, root, () => git(root, ['ls-files', '--', ...specs])?.split('\n').filter(Boolean));
}

/**
 * The text formats that engines in use write and that can name another file. No engine is assumed: what matches is
 * searched. `*.meta` and `*.import` are left out on purpose: they describe the very file they stand beside.
 */
const SOURCES = [
  // code
  'gd', 'cs', 'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'vue', 'svelte', 'astro', 'rs', 'lua', 'py', 'h', 'hpp', 'c', 'cpp', 'java', 'kt', 'swift', 'go', 'gml', 'hx',
  // scenes and assets (Godot, Unity, Defold, GameMaker, Cocos, Bevy, Tiled)
  'tscn', 'tres', 'godot', 'unity', 'prefab', 'asset', 'mat', 'controller', 'overrideController', 'anim', 'playable', 'uxml', 'uss', 'asmdef', 'inputactions', 'spriteatlas',
  'terrainlayer', 'preset', 'mixer', 'vfx', 'shadergraph', 'shader', 'gdshader', 'hlsl', 'glsl', 'wgsl', 'collection', 'go', 'gui', 'atlas', 'tilesource', 'script', 'yy', 'yyp', 'scene', 'ron', 'tmx',
  // data and pages
  'json', 'html', 'css', 'scss', 'less', 'xml', 'cfg', 'toml', 'yaml', 'yml', 'ini', 'uproject', 'uplugin', 'gltf', 'mtl', 'fnt',
].map((e) => `*.${e}`);
/** Formats that may name a file and are not text: a search never reads them. */
const BINARY = ['uasset', 'umap', 'scn', 'res', 'blend', 'fbx', 'glb', 'riv', 'swf', 'fla', 'c3p', 'unitypackage'];
const GIT_MS = 20_000;

/** How many tracked files of each format the search of the project leaves unread. */
export type Unread = { ext: string; n: number }[];

/** A search of the whole tree; `git grep` exits 1 when nothing matches, which is an answer. */
async function grep(root: string, list: readonly string[], signal: AbortSignal): Promise<Map<string, string[]> | undefined> {
  const args = ['-C', root, '-c', 'core.quotepath=off', 'grep', '-I', '-o', '-F', ...list.flatMap((w) => ['-e', w]), '--', ...SOURCES];
  let out = '';
  try {
    out = (await childRun('git', args, { signal, timeout: GIT_MS, maxBuffer: 32 * 1024 * 1024 })).toString('utf8');
  } catch (e) {
    if ((e as { code?: unknown } | null)?.code !== 1) return undefined;
  }
  const by = new Map<string, Set<string>>(list.map((w) => [w, new Set<string>()]));
  for (const line of out.split('\n')) {
    const at = line.lastIndexOf(':');
    if (at > 0) by.get(line.slice(at + 1))?.add(line.slice(0, at));
  }
  return new Map([...by].map(([k, v]) => [k, [...v].sort()]));
}

/** word -> the source files that contain it, for many words in one search; undefined = nothing to search. */
export function filesNaming(gameId: string, root: string | null, words: readonly string[]): Measured<Map<string, string[]>> | undefined {
  const list = [...new Set(words)].filter((w) => w.length > 2).sort();
  if (!root || !list.length) return undefined;
  const stamp = dependOnProject(root);
  if (stamp === undefined) return undefined;
  return measured(`grep|${root}|${stamp}|${list.join('|')}`, gameId, (signal) => grep(root, list, signal));
}

/** The formats present in the project that a search cannot read: binary ones, and text formats saved as binary. */
async function unreadOf(root: string, signal: AbortSignal): Promise<Unread | undefined> {
  const args = ['-C', root, '-c', 'core.quotepath=off', 'ls-files', '--eol', '--', ...SOURCES, ...BINARY.map((e) => `*.${e}`)];
  let out: string;
  try {
    out = (await childRun('git', args, { signal, timeout: GIT_MS, maxBuffer: 32 * 1024 * 1024 })).toString('utf8');
  } catch { return undefined; }
  const by = new Map<string, number>();
  for (const line of out.split('\n')) {
    const tab = line.indexOf('\t');
    if (tab < 0) continue;
    const ext = path.posix.extname(line.slice(tab + 1).trim()).slice(1).toLowerCase();
    // The working tree's file is what a search reads.
    if (BINARY.includes(ext) || /\sw\/-text\s/.test(line.slice(0, tab))) by.set(ext, (by.get(ext) ?? 0) + 1);
  }
  return [...by].map(([ext, n]) => ({ ext, n })).sort((a, b) => b.n - a.n || a.ext.localeCompare(b.ext));
}

export function unreadByTheSearch(gameId: string, root: string): Measured<Unread> | undefined {
  const stamp = dependOnProject(root);
  if (stamp === undefined) return undefined;
  return measured(`unread|${root}|${stamp}`, gameId, (signal) => unreadOf(root, signal));
}
