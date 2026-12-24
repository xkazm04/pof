/**
 * Server-only (fs): the copies folder, `<dir of the database>/copies/`. It carries the scratch marker as a keeper
 * (`scripts/storage/scratch.mjs`, `docs/architecture/storage-retention.md`), and it is the only place this module
 * deletes anything, one named file at a time.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CopyInfo, CopyReason } from './types';

export const MARKER = '.poof-scratch.json';
const OWNER = 'poof';
const PURPOSE = 'safe copies of pof.db';

const NAME = /^pof-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(\d{3})Z-(start|daily|asked|before-migration|before-restore)\.db$/;

export function copiesDir(dbPath: string): string {
  return path.join(path.dirname(path.resolve(dbPath)), 'copies');
}

/** Make the folder and its marker when either is missing. */
export function ensureCopiesDir(dbPath: string): string {
  const dir = copiesDir(dbPath);
  fs.mkdirSync(dir, { recursive: true });
  const marker = path.join(dir, MARKER);
  if (!fs.existsSync(marker)) {
    const body = { schema: 1, owner: OWNER, purpose: PURPOSE, ttlDays: null, createdAt: new Date().toISOString(), createdBy: 'src/lib/copies' };
    fs.writeFileSync(marker, `${JSON.stringify(body, null, 2)}\n`);
  }
  return dir;
}

export function copyName(at: Date, reason: CopyReason): string {
  return `pof-${at.toISOString().replace(/[-:.]/g, '')}-${reason}.db`;
}

/** The facts a file name carries, or null for a file that is not one of ours. */
export function parseCopyName(name: string): { at: string; reason: CopyReason } | null {
  const m = NAME.exec(name);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, ms, reason] = m;
  const at = `${y}-${mo}-${d}T${h}:${mi}:${s}.${ms}Z`;
  return Number.isNaN(Date.parse(at)) ? null : { at, reason: reason as CopyReason };
}

/** Every copy in the folder, newest first. A missing folder holds none. */
export function listCopies(dbPath: string): CopyInfo[] {
  const dir = copiesDir(dbPath);
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
  const out: CopyInfo[] = [];
  for (const name of names) {
    const parsed = parseCopyName(name);
    if (!parsed) continue;
    try {
      const st = fs.lstatSync(path.join(dir, name));
      if (st.isFile()) out.push({ name, ...parsed, bytes: st.size });
    } catch { /* removed meanwhile */ }
  }
  return out.sort((a, b) => b.name.localeCompare(a.name));
}

const within = (child: string, parent: string): boolean => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

/**
 * Why nothing may be deleted in `dir`, or null. It must be a real folder carrying this module's marker, and never a
 * drive root, the home folder or anything in the folder Poof runs from.
 */
export function deletionRefusal(dir: string, repoRoot = process.cwd()): string | null {
  let real: string;
  try {
    if (fs.lstatSync(dir).isSymbolicLink()) return 'the folder is a link';
    real = fs.realpathSync(dir);
  } catch {
    return 'the folder is not on disk';
  }
  if (path.parse(real).root === real) return 'the folder is a drive root';
  if (path.relative(real, os.homedir()) === '') return 'the folder is the home folder';
  if (within(real, fs.realpathSync(repoRoot))) return 'the folder is inside the folder Poof runs from';
  try {
    const m = JSON.parse(fs.readFileSync(path.join(real, MARKER), 'utf8')) as { owner?: unknown; purpose?: unknown };
    return m.owner === OWNER && m.purpose === PURPOSE ? null : 'the folder carries another marker';
  } catch {
    return 'the folder carries no marker';
  }
}

/** Delete one regular file of the copies folder, by its bare name. Anything else is left alone. */
export function removeInCopies(dbPath: string, name: string): boolean {
  const dir = copiesDir(dbPath);
  if (path.basename(name) !== name || deletionRefusal(dir) !== null) return false;
  const file = path.join(dir, name);
  try {
    if (!fs.lstatSync(file).isFile()) return false;
    fs.unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}

/** Write a small JSON file of the folder whole or not at all. */
export function writeJson(dbPath: string, name: string, value: unknown): void {
  const file = path.join(ensureCopiesDir(dbPath), name);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2));
  fs.renameSync(`${file}.tmp`, file);
}

export function readJson<T>(dbPath: string, name: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(copiesDir(dbPath), name), 'utf8')) as T;
  } catch {
    return null;
  }
}
