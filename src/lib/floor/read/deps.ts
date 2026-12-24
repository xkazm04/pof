/**
 * Server-only: what a read model depended on, so a built model can be reused exactly as long as nothing it read has
 * changed (`./serve`). Never a clock: every signal is read again on every request.
 *
 *  - the database: `PRAGMA data_version` (another connection committed) with `total_changes()` (this one wrote);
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

/** Report signals collected earlier to the current `tracked` (a reused part depends on what it was built from). */
export function inherit(deps: Deps): void {
  if (recording) for (const [k, d] of deps) if (!recording.has(k)) recording.set(k, d);
}

const ownChanges = new WeakMap<Database.Database, Database.Statement<[], { n: number }>>();

/** Changes whenever any connection (this one included) committed a write to the database. */
export function dbVersion(db: Database.Database): string {
  let st = ownChanges.get(db);
  if (!st) ownChanges.set(db, (st = db.prepare<[], { n: number }>('SELECT total_changes() AS n')));
  return `${String(db.pragma('data_version', { simple: true }))}:${st.get()?.n ?? 0}`;
}
