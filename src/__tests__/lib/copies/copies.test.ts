/** Safe copies on temporary databases, one of them really damaged: no path may lose a good copy or keep a bad one. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { healthOf, isDamage, type Opener } from '@/lib/copies/check';
import { MARKER, copiesDir, copyName, deletionRefusal, listCopies, removeInCopies } from '@/lib/copies/folder';
import { makeCopy } from '@/lib/copies/make';
import { pruneCopies, spread } from '@/lib/copies/prune';
import type { CopyInfo } from '@/lib/copies/types';
import { readMarker } from '../../../../scripts/storage/scratch.mjs';
import { corruptHeader, corruptPages, folderBytes, makeDb, words, write } from './fixture';

const open: Opener = (file, options) => new Database(file, options);
const copy = (dbPath: string, day?: string) => makeCopy({ dbPath, reason: 'asked', open, ...(day ? { now: () => new Date(day) } : {}) });

describe('making a copy', () => {
  it('writes one whole file, in a folder marked as a keeper', async () => {
    const db = makeDb();
    const r = await copy(db);
    expect(r).toMatchObject({ ok: true, data: { made: true } });
    const [c] = listCopies(db);
    expect(words(path.join(copiesDir(db), c.name))).toEqual({ kept: 400 });
    expect(fs.readdirSync(copiesDir(db)).sort()).toEqual([MARKER, c.name].sort());
    expect(readMarker(copiesDir(db))).toMatchObject({ ok: true, marker: { ttlDays: null } });
  });

  it('holds what is still only in the journal of an open database', async () => {
    const db = makeDb(1);
    const holder = new Database(db);
    holder.pragma('wal_autocheckpoint = 0');
    holder.prepare('INSERT INTO answers (word) VALUES (?)').run('journal');
    expect(fs.statSync(`${db}-wal`).size).toBeGreaterThan(0);
    await copy(db);
    holder.close();
    expect(words(path.join(copiesDir(db), listCopies(db)[0].name))).toEqual({ kept: 1, journal: 1 });
  });

  it('makes no second copy of unchanged data, and one after a change', async () => {
    const db = makeDb();
    await copy(db);
    expect(await copy(db)).toEqual({ ok: true, data: { made: false, why: 'unchanged' } });
    write(db, 'later');
    expect(await copy(db)).toMatchObject({ ok: true, data: { made: true } });
    expect(listCopies(db)).toHaveLength(2);
  });

  it.each([['pages', corruptPages], ['header', corruptHeader]])('a database with damaged %s gives no copy and removes none', async (_what, damage) => {
    const db = makeDb();
    await copy(db, '2026-01-01T10:00:00Z');
    const before = folderBytes(db);
    damage(db);
    expect(healthOf(db, open).state).toBe('damaged');
    const r = await copy(db);
    expect(r.ok).toBe(false);
    expect(folderBytes(db)).toEqual(before);
    expect(fs.readdirSync(copiesDir(db))).toHaveLength(2);
  });

  it('keeps no copy of an emptied database over a full one', async () => {
    const db = makeDb();
    await copy(db);
    const before = folderBytes(db);
    fs.writeFileSync(db, '');
    for (const s of ['-wal', '-shm']) fs.rmSync(`${db}${s}`, { force: true });
    expect(await copy(db)).toEqual({ ok: true, data: { made: false, why: 'empty' } });
    expect(folderBytes(db)).toEqual(before);
  });

  it('says there is nothing to copy when there is no database, and names damage by SQLite\u2019s own codes', async () => {
    expect((await copy(path.join(makeTempDir('pof-copies-'), 'pof.db'))).ok).toBe(false);
    expect(isDamage({ code: 'SQLITE_CORRUPT_INDEX' })).toBe(true);
    expect(isDamage({ code: 'SQLITE_NOTADB' })).toBe(true);
    for (const code of ['SQLITE_BUSY', 'SQLITE_FULL', 'EACCES']) expect(isDamage({ code })).toBe(false);
  });
});

describe('which copies are kept', () => {
  const at = (iso: string, reason = 'daily' as const): CopyInfo => ({ name: copyName(new Date(iso), reason), at: new Date(iso).toISOString(), reason, bytes: 1 });

  it('keeps 7 days, 4 earlier weeks and the newest three, oldest dropped first', () => {
    const days = Array.from({ length: 90 }, (_, i) => at(new Date(Date.UTC(2026, 5, 30) - i * 86_400_000).toISOString()));
    const kept = days.filter((c) => spread(days).has(c.name)).map((c) => c.at.slice(0, 10));
    expect(kept.slice(0, 7)).toEqual(days.slice(0, 7).map((c) => c.at.slice(0, 10)));
    expect(kept).toHaveLength(11);
    expect(kept.at(-1)! > '2026-05-01').toBe(true);
  });

  it('many copies of one day do not push older days out', () => {
    const today = Array.from({ length: 30 }, (_, i) => at(new Date(Date.UTC(2026, 5, 30, 12) - i * 60_000).toISOString()));
    const old = at('2026-06-29T10:00:00Z');
    expect(spread([...today, old]).has(old.name)).toBe(true);
  });

  it('never removes the fullest copy, and leaves files that are not its own', async () => {
    const db = makeDb();
    await copy(db, '2026-01-01T10:00:00Z');
    const full = listCopies(db)[0].name;
    fs.writeFileSync(path.join(copiesDir(db), 'mine.db'), 'not a copy');
    const small = new Database(db);
    small.exec('DELETE FROM answers');
    small.close();
    for (let i = 0; i < 20; i++) {
      write(db, `w${i}`);
      await copy(db, new Date(Date.UTC(2026, 2, 1) + i * 7 * 86_400_000).toISOString());
    }
    const names = listCopies(db).map((c) => c.name);
    expect(names).toContain(full);
    expect(names.length).toBeLessThanOrEqual(13);
    expect(fs.existsSync(path.join(copiesDir(db), 'mine.db'))).toBe(true);
  });
});

describe('what may be deleted', () => {
  it('refuses a folder without its marker, the repo, the home folder, a drive root and a link', () => {
    const bare = makeTempDir('pof-copies-');
    expect(deletionRefusal(bare)).toMatch(/marker/);
    expect(deletionRefusal(path.join(process.cwd(), 'src'))).toMatch(/runs from/);
    expect(deletionRefusal(os.homedir())).toMatch(/home/);
    expect(deletionRefusal(path.parse(bare).root)).toMatch(/root/);
    const link = path.join(bare, 'link');
    fs.symlinkSync(makeTempDir('pof-copies-'), link, 'junction');
    expect(deletionRefusal(link)).toMatch(/link/);
  });

  it('deletes no file of an unmarked copies folder, and nothing outside it', async () => {
    const db = makeDb();
    await copy(db);
    const { name } = listCopies(db)[0];
    expect(removeInCopies(db, '../pof.db')).toBe(false);
    fs.unlinkSync(path.join(copiesDir(db), MARKER));
    expect(removeInCopies(db, name)).toBe(false);
    expect(pruneCopies(db, open)).toEqual([]);
    expect(listCopies(db)).toHaveLength(1);
  });
});
