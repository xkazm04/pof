/**
 * Server-only: what a read model depended on, so a built model can be reused exactly as long as nothing it read has
 * changed (`./serve`). Every signal is read again on every request; the clock only ends a kept value at the full hour.
 *
 *  - the database: every statement of a build is seen as it runs, and names what it read: a table, or one game's rows
 *    of it (`@/lib/db-changes`). What those counters cannot see (another process wrote, the schema changed) is `dbBase`,
 *    which whoever keeps a value compares first;
 *  - the files: a reader that opens or looks for a file calls `dependOnFile(abs)` first. `door.readJsonFile` and
 *    `places.resolveGameFile` do it for everyone, so a builder that goes through them needs no extra line;
 *  - anything else (a folder of lanes, a ledger on disk): `dependOn(key, probe)` with a cheap probe answering a string.
 *
 * `tracked(build)` runs a synchronous builder and returns the signals it consulted. Each is read BEFORE the value it
 * guards, so a change during the build makes the next request rebuild, never keeps the older value. Outside `tracked`
 * both calls do nothing.
 */
import fs from 'node:fs';
import type Database from 'better-sqlite3';
import { changesOf, onRead } from '@/lib/db-changes';

export interface Dep { seen: string; probe: () => string }
export type Deps = Map<string, Dep>;

let recording: Deps | null = null;
/** The collectors around the current one, nearest last. */
const around: Deps[] = [];

/** `seen`: what the probe answered before the value was read, for a caller that already asked. */
export function dependOn(key: string, probe: () => string, seen?: string): void {
  if (!recording || recording.has(key)) return;
  // A signal a surrounding build already read is not read again: its earlier answer can only rebuild sooner.
  const had = around.find((d) => d.has(key))?.get(key);
  recording.set(key, had ?? { seen: seen ?? probe(), probe });
}

/** `<mtime>:<size>` of a file or folder, `-` when it is not there. */
export function fileStamp(abs: string): string {
  try {
    const st = fs.statSync(abs, { throwIfNoEntry: false });
    return st ? `${st.mtimeMs}:${st.size}` : '-';
  } catch { return '-'; }
}

export function dependOnFile(abs: string): void {
  dependOn(`file:${abs}`, () => fileStamp(abs));
}

/** Run a synchronous builder and collect what it depended on (a nested call reports to the outer one too). */
export function tracked<T>(build: () => T): { value: T; deps: Deps } {
  const outer = recording;
  const deps: Deps = new Map();
  recording = deps;
  if (outer) around.push(outer);
  // Said on every build, so a module loaded twice (dev reload) cannot leave the statements unheard.
  onRead(heard);
  try {
    return { value: build(), deps };
  } finally {
    if (outer) around.pop();
    recording = outer;
    if (outer) for (const [k, d] of deps) if (!outer.has(k)) outer.set(k, d);
  }
}

/** True while every signal still reads what it read. */
export function unchanged(deps: Deps): boolean {
  for (const d of deps.values()) if (d.probe() !== d.seen) return false;
  return true;
}

/** What a build already took over whole: a source asked for a hundred times in one read is merged once. */
const taken = new WeakMap<Deps, WeakSet<Deps>>();

/** Report signals collected earlier to the current `tracked` (a reused part depends on what it was built from). */
export function inherit(deps: Deps): void {
  if (!recording || recording === deps) return;
  let had = taken.get(recording);
  if (!had) taken.set(recording, (had = new WeakSet()));
  if (had.has(deps)) return;
  had.add(deps);
  for (const [k, d] of deps) if (!recording.has(k)) recording.set(k, d);
}

let asked = 0;
/** What this build reads can change with no signal (a run another process works on): it is not kept. */
export function dependOnNow(what: string): void {
  dependOn(`now:${what}`, () => String(++asked));
}

const HOUR_MS = 3_600_000;

/**
 * What can change without a signal: part of every key a value is kept under, read before the build. That is the
 * database where no counter sees it, and the hour: "today" and "the last seven days" move on when nobody writes.
 */
export const dbBase = (db: Database.Database): string => `${changesOf(db).base()}|${Math.floor(Date.now() / HOUR_MS)}`;

function heard(conn: Database.Database, sql: string, params: readonly unknown[]): void {
  if (!recording) return;
  const seen = changesOf(conn);
  for (const key of seen.readsOf(sql, params)) dependOn(`db:${key}`, () => String(seen.count(key)));
}
