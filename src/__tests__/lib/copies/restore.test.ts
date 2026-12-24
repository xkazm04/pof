/**
 * Restore on temporary databases: the files replaced are set aside byte for byte, a damaged database comes back from a
 * copy, and a restore that cannot be done leaves everything as it was.
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyPendingRestore } from '@/lib/copies/apply';
import type { Opener } from '@/lib/copies/check';
import { copiesDir, listCopies } from '@/lib/copies/folder';
import { makeCopy } from '@/lib/copies/make';
import { readPending, readResult, writePending } from '@/lib/copies/pending';
import { cancelRestore, copiesStatus, requestRestore } from '@/lib/copies/service';
import { corruptPages, makeDb, words, write } from './fixture';

const open: Opener = (file, options) => new Database(file, options);
const gate = globalThis as typeof globalThis & { __pofRestoreHeld?: boolean };
beforeEach(() => { delete gate.__pofRestoreHeld; });

/** A database with one copy of its `kept` rows, then more work after it. */
async function withCopy(): Promise<{ db: string; name: string }> {
  const db = makeDb(20);
  await makeCopy({ dbPath: db, reason: 'asked', open });
  write(db, 'after', 5);
  return { db, name: listCopies(db)[0].name };
}

/** The live files as they are on disk. */
function live(db: string): Record<string, string> {
  return Object.fromEntries(['', '-wal', '-shm'].filter((s) => fs.existsSync(db + s)).map((s) => [s, fs.readFileSync(db + s).toString('base64')]));
}

const asideOf = (db: string) => {
  const root = path.join(path.dirname(db), 'set-aside');
  return fs.readdirSync(root).map((d) => path.join(root, d));
};

describe('restore at the next start', () => {
  it('puts the copy in place and keeps what it replaced, and a copy of that too', async () => {
    const { db, name } = await withCopy();
    expect((await requestRestore(name, db)).ok).toBe(true);
    write(db, 'last', 1);
    const replaced = fs.readFileSync(db);
    applyPendingRestore(db, open);
    expect(words(db)).toEqual({ kept: 20 });
    const [aside] = asideOf(db);
    expect(fs.readFileSync(path.join(aside, 'pof.db')).equals(replaced)).toBe(true);
    const latest = listCopies(db).find((c) => c.reason === 'before-restore')!;
    expect(words(path.join(copiesDir(db), latest.name))).toEqual({ kept: 20, after: 5, last: 1 });
    expect(readPending(db)).toBeNull();
    expect(readResult(db)).toMatchObject({ ok: true });
  });

  it('brings a really damaged database back, its files set aside together', async () => {
    const { db, name } = await withCopy();
    corruptPages(db);
    fs.writeFileSync(`${db}-wal`, 'old journal');
    const before = live(db);
    expect(copiesStatus(true, db)).toMatchObject({ database: { state: 'damaged' }, lastGood: { name } });
    expect((await requestRestore(name, db)).ok).toBe(true);
    applyPendingRestore(db, open);
    expect(words(db)).toEqual({ kept: 20 });
    const [aside] = asideOf(db);
    for (const [suffix, bytes] of Object.entries(before)) {
      if (suffix !== '-shm') expect(fs.readFileSync(path.join(aside, `pof.db${suffix}`)).toString('base64'), suffix).toBe(bytes);
    }
  });

  it('does nothing while another connection holds the database, and works once it is closed', async () => {
    const { db, name } = await withCopy();
    await requestRestore(name, db);
    const holder = new Database(db);
    holder.pragma('wal_autocheckpoint = 0');
    holder.prepare('INSERT INTO answers (word) VALUES (?)').run('held');
    const main = fs.readFileSync(db);
    applyPendingRestore(db, open);
    expect(fs.readFileSync(db).equals(main)).toBe(true);
    expect(holder.prepare("SELECT COUNT(*) AS c FROM answers WHERE word = 'held'").get()).toEqual({ c: 1 });
    expect(readResult(db)).toMatchObject({ ok: false, message: expect.stringContaining('another program holds') });
    expect(readPending(db)?.name).toBe(name);
    holder.close();
    expect(words(db)).toEqual({ kept: 20, after: 5, held: 1 });
    applyPendingRestore(db, open);
    expect(words(db)).toEqual({ kept: 20 });
  });

  it('refuses a copy that no longer passes its check and leaves the database', async () => {
    const { db, name } = await withCopy();
    await requestRestore(name, db);
    corruptPages(path.join(copiesDir(db), name));
    const before = live(db);
    applyPendingRestore(db, open);
    expect(live(db)).toEqual(before);
    expect(readResult(db)).toMatchObject({ ok: false });
    expect(readPending(db)).toBeNull();
    expect((await requestRestore(name, db)).ok).toBe(false);
    expect((await requestRestore('../pof.db', db)).ok).toBe(false);
  });

  it('finishes a swap that was cut off with the database moved away', async () => {
    const { db, name } = await withCopy();
    const aside = path.join(path.dirname(db), 'set-aside', 'cut');
    fs.mkdirSync(aside, { recursive: true });
    fs.renameSync(db, path.join(aside, 'pof.db'));
    writePending(db, { name, askedAt: new Date().toISOString(), switching: { aside } });
    expect(cancelRestore(db).ok).toBe(false);
    applyPendingRestore(db, open);
    expect(words(db)).toEqual({ kept: 20 });
    expect(asideOf(db).some((d) => words(path.join(d, 'pof.db')).after === 5)).toBe(true);
  });

  it('does not open the way while another live process is swapping', async () => {
    const { db, name } = await withCopy();
    await requestRestore(name, db);
    fs.writeFileSync(path.join(copiesDir(db), 'restore.lock'), String(process.ppid));
    const before = live(db);
    expect(() => applyPendingRestore(db, open)).toThrow(/restoring/);
    expect(live(db)).toEqual(before);
  });

  it('can be withdrawn', async () => {
    const { db, name } = await withCopy();
    await requestRestore(name, db);
    expect(cancelRestore(db).ok).toBe(true);
    applyPendingRestore(db, open);
    expect(words(db)).toEqual({ kept: 20, after: 5 });
  });
});

describe('through getDb', () => {
  const load = async (db: string) => {
    process.env.POF_DB_PATH = db;
    vi.resetModules();
    return import('@/lib/db');
  };

  it('copies before a schema upgrade, never restores in the process that asked, and restores at the next start', async () => {
    const db = makeDb(3);
    const first = await load(db);
    first.getDb();
    const upgrade = listCopies(db).find((c) => c.reason === 'before-migration')!;
    expect(words(path.join(copiesDir(db), upgrade.name))).toEqual({ kept: 3 });
    first.getDb().prepare('INSERT INTO answers (word) VALUES (?)').run('later');
    const service = await import('@/lib/copies/service');
    expect((await service.requestRestore(upgrade.name, db)).ok).toBe(true);
    const again = await load(db);
    expect(again.getDb().prepare('SELECT COUNT(*) AS c FROM answers').get()).toEqual({ c: 4 });
    again.getDb().close();
    first.getDb().close();
    delete gate.__pofRestoreHeld;
    const next = await load(db);
    expect(next.getDb().prepare('SELECT COUNT(*) AS c FROM answers').get()).toEqual({ c: 3 });
    next.getDb().close();
  });
});
