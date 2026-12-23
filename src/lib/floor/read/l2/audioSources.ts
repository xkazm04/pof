/**
 * Server-only: what a game's own folder says about its sounds: the sound files, the tables that say when a sound
 * plays, a written script a note names, and the source files that make sound in code. Read by shape, never by game:
 * a table row counts when it has an `id` and names a sound file the game holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ScriptLine } from '@/lib/floor/model/l2/audio';
import { readJsonFile } from '@/lib/floor/door';
import { dependOnFile } from '../deps';
import { trunc } from '../derive';
import type { FloorGame } from '../game';
import { commentWords } from './noteWords';
import { notSearchable, projectFiles } from './projectFiles';
import { soundBase, soundStem } from './audioCues';

const SOUND = ['*.ogg', '*.wav', '*.mp3', '*.flac', '*.m4a', '*.aif', '*.aiff', '*.opus'];
/** Formats that may hold a sound inside them: a list of sound files never sees it. */
const HOLDERS = ['uasset', 'bank', 'bnk', 'pck', 'unitypackage', 'xnb'];

/** The game's sound files (relative paths). Empty also when nothing was searched: ask `soundGaps` before saying "none". */
export const soundFiles = (game: FloorGame): string[] => projectFiles(game.root, SOUND) ?? [];

export interface SoundGaps {
  /** The folder was not searched, and why. */
  notSearched?: string;
  /** It was searched, but it holds files that may carry sounds the search can not see into. */
  unread?: string;
}

/** What keeps "no sound file found" from being known. */
export function soundGaps(game: FloorGame): SoundGaps {
  const why = notSearchable(game.root);
  if (why) return { notSearched: why };
  const held = projectFiles(game.root, HOLDERS.map((e) => `*.${e}`)) ?? [];
  if (!held.length) return {};
  const kinds = [...new Set(held.map((f) => path.posix.extname(f).toLowerCase()))].sort();
  return { unread: `The project holds ${kinds.join(' and ')} files. A sound may be stored inside one, and the search does not look inside them.` };
}

export interface CueRow { id: string; text?: string; sound: string }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Rows of a data table that name one of the sounds: `{ id, doc, sound: "pistol_shot" }`, at any depth. */
export function cueRows(doc: unknown, sounds: ReadonlySet<string>): CueRow[] {
  const out: CueRow[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 6 || out.length > 2000) return;
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return; }
    if (!isObj(v)) return;
    if (typeof v.id === 'string') {
      const sound = Object.entries(v).find(([k, x]) => k !== 'id' && typeof x === 'string' && sounds.has(soundStem(x)))?.[1];
      if (typeof sound === 'string') out.push({ id: v.id, sound: soundStem(sound), ...(typeof v.doc === 'string' && v.doc.trim() ? { text: trunc(v.doc, 600) } : {}) });
    }
    for (const x of Object.values(v)) if (x && typeof x === 'object') walk(x, depth + 1);
  };
  walk(doc, 0);
  return out;
}

const TABLE = /(audio|sound|sfx|music|cue)[^/]*\.json$/i;

/** Every "this event plays that sound" row in the game's sound tables. */
export function cueTable(game: FloorGame): CueRow[] {
  if (!game.root) return [];
  const root = game.root;
  const files = soundFiles(game);
  if (!files.length) return [];
  const sounds = new Set(files.flatMap((f) => [soundBase(f), soundStem(f)]));
  const tables = (projectFiles(root, ['*.json']) ?? []).filter((f) => TABLE.test(f) && !/schema|(^|\/)(tests?|dev|evidence)\//i.test(f)).slice(0, 12);
  const out: CueRow[] = [];
  for (const t of tables) {
    const abs = path.join(root, t);
    try { if (fs.statSync(abs).size > 2_000_000) continue; } catch { continue; }
    const doc = readJsonFile(abs);
    if (doc.ok) for (const r of cueRows(doc.data, sounds)) if (!out.some((x) => x.id === r.id && x.sound === r.sound)) out.push(r);
  }
  return out;
}

const TEXT_KEYS = ['text', 't', 'line'] as const;
const WHO_KEYS = ['speaker', 'who', 'character'] as const;

/** The spoken lines of a script document: every object with an id, a speaker and its words. */
export function scriptLines(doc: unknown): ScriptLine[] {
  const out: ScriptLine[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 5 || out.length >= 400) return;
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return; }
    if (!isObj(v)) return;
    const text = TEXT_KEYS.map((k) => v[k]).find((x) => typeof x === 'string' && x.trim());
    const who = WHO_KEYS.map((k) => v[k]).find((x) => typeof x === 'string' && x.trim());
    if (typeof v.id === 'string' && typeof text === 'string' && typeof who === 'string') {
      const beat = typeof v.beat === 'number' ? `Beat ${v.beat}` : typeof v.beat === 'string' ? trunc(v.beat, 200) : undefined;
      out.push({ id: v.id.slice(0, 200), speaker: who.slice(0, 600), text: text.slice(0, 4000), ...(beat ? { beat } : {}), ...(v.draft === true ? { draft: true } : {}) });
      return;
    }
    for (const x of Object.values(v)) if (x && typeof x === 'object') walk(x, depth + 1);
  };
  walk(doc, 0);
  return out;
}

/** The project file a note names, by its path or, failing that, its bare name (nearest to `beside` first). */
export function namedFile(game: FloorGame, name: string, beside?: string): string | undefined {
  const bare = path.posix.basename(name);
  const hits = (projectFiles(game.root, [`*${path.posix.extname(bare)}`]) ?? []).filter((f) => f === name || f.endsWith(`/${name}`) || path.posix.basename(f) === bare);
  return hits.find((f) => f === name) ?? hits.find((f) => beside && path.posix.dirname(f) === path.posix.dirname(beside)) ?? hits[0];
}

export function readScript(game: FloorGame, rel: string): ScriptLine[] {
  const doc = game.root ? readJsonFile(path.join(game.root, rel)) : undefined;
  return doc?.ok ? scriptLines(doc.data) : [];
}

export interface CodeSound { path: string; name: string; lines: number; makes: { name: string; note?: string }[] }

const EXPORT = /^export\s+(?:async\s+)?(?:function|class|const)\s+([A-Za-z_]\w*)/;

/** What a source file exports, each with the comment written above it. */
export function exportsOf(text: string): { name: string; note?: string }[] {
  const lines = text.split(/\r?\n/);
  return lines.flatMap((line, i) => {
    const m = EXPORT.exec(line);
    if (!m) return [];
    const note: string[] = [];
    for (let k = i - 1; k >= 0 && /^\s*(\/\/|\*|\/\*\*?)/.test(lines[k]); k--) note.unshift(lines[k].replace(/^\s*(\/\/+|\/\*\*?|\*\/?)\s?/, '').replace(/\*\/\s*$/, '').trim());
    const words = commentWords(trunc(note.filter(Boolean).join(' '), 400));
    return [{ name: m[1], ...(words ? { note: words } : {}) }];
  });
}

/** The source files a note names as the place a sound is made. */
export function codeSounds(game: FloorGame, names: readonly string[]): CodeSound[] {
  const out: CodeSound[] = [];
  for (const n of names) {
    if (!/\.(ts|tsx|js|gd|cs)$/i.test(n)) continue;
    const rel = namedFile(game, n, out[out.length - 1]?.path);
    if (!rel || !game.root || out.some((x) => x.path === rel)) continue;
    const abs = path.join(game.root, rel);
    dependOnFile(abs);
    try {
      const text = fs.readFileSync(abs, 'utf8');
      const bare = soundStem(rel);
      out.push({ path: rel, name: bare.charAt(0).toUpperCase() + bare.slice(1).replace(/[_-]+/g, ' '), lines: text.split('\n').length, makes: exportsOf(text) });
    } catch { /* the note names a file the project no longer holds: nothing to show */ }
  }
  return out;
}
