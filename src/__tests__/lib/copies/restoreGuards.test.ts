/** A restore never lets a removed device back in, and a file that cannot be deleted never stops Poof from starting. */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UI_TIMEOUTS } from '@/lib/constants';
import { applyPendingRestore } from '@/lib/copies/apply';
import type { Opener } from '@/lib/copies/check';
import { MARKER, copiesDir, listCopies } from '@/lib/copies/folder';
import { makeCopy } from '@/lib/copies/make';
import { readPending, readResult, writePending } from '@/lib/copies/pending';
import { copiesStatus, requestRestore } from '@/lib/copies/service';
import { makeDb, words, write } from './fixture';

const open: Opener = (file, options) => new Database(file, options);
const gate = globalThis as typeof globalThis & { __pofRestoreHeld?: boolean };
beforeEach(() => { delete gate.__pofRestoreHeld; });
afterEach(() => vi.restoreAllMocks());

async function withCopy(): Promise<{ db: string; name: string }> {
  const db = makeDb(20);
  await makeCopy({ dbPath: db, reason: 'asked', open });
  write(db, 'after', 5);
  return { db, name: listCopies(db)[0].name };
}

const bytes = (file: string) => fs.readFileSync(file).toString('base64');
/** POF_DB_PATH inside the folder Poof runs from. */
const insideRepo = (db: string) => vi.spyOn(process, 'cwd').mockReturnValue(path.dirname(db));

describe('a restore and the allowed devices', () => {
  it('refuses the credential of a device removed after the copy, and leaves the copy as it was', async () => {
    const db = makeDb(3);
    process.env.POF_DB_PATH = db;
    vi.resetModules();
    const app = await import('@/lib/db');
    const devices = await import('@/lib/devices/devicesDb');
    const { device, secret } = devices.addDevice('Phone');
    await makeCopy({ dbPath: db, reason: 'asked', open });
    const { name } = listCopies(db)[0];
    const copy = bytes(path.join(copiesDir(db), name));
    expect(devices.removeDevice(device.id)).toBe(true);
    expect((await requestRestore(name, db)).ok).toBe(true);
    app.getDb().close();
    applyPendingRestore(db, open);
    vi.resetModules();
    const again = await import('@/lib/devices/devicesDb');
    expect(again.deviceBySecret(secret)).toBeNull();
    expect(again.listDevices()).toEqual([]);
    (await import('@/lib/db')).getDb().close();
    expect(readResult(db)).toMatchObject({ ok: true, message: expect.stringContaining('Devices you had allowed must ask again.') });
    expect(bytes(path.join(copiesDir(db), name))).toBe(copy);
    expect(fs.readdirSync(copiesDir(db)).filter((f) => f.startsWith('restoring'))).toEqual([]);
  });

  it('restores a copy with no devices table as before, and says nothing of devices', async () => {
    const { db, name } = await withCopy();
    await requestRestore(name, db);
    applyPendingRestore(db, open);
    expect(words(db)).toEqual({ kept: 20 });
    expect(readResult(db)?.message).not.toContain('Devices');
  });
});

describe('a copies folder nothing may be deleted in', () => {
  it('takes no request, and writes nothing', async () => {
    const { db, name } = await withCopy();
    fs.unlinkSync(path.join(copiesDir(db), MARKER));
    const before = fs.readdirSync(copiesDir(db));
    const r = await requestRestore(name, db);
    expect(!r.ok && r.error).toContain('no marker');
    expect(fs.readdirSync(copiesDir(db))).toEqual(before);
  });

  it('does not stop a start with a waiting request: the database opens and stays as it is', async () => {
    const { db, name } = await withCopy();
    writePending(db, { name, askedAt: new Date().toISOString() });
    insideRepo(db);
    const main = bytes(db);
    applyPendingRestore(db, open);
    applyPendingRestore(db, open);
    expect(bytes(db)).toBe(main);
    expect(readPending(db)).toBeNull();
    expect(copiesStatus(true, db).lastResult).toMatchObject({ ok: false, message: expect.stringContaining('runs from') });
  });

  it('still finishes a swap that was cut off, start after start', async () => {
    const { db, name } = await withCopy();
    const aside = path.join(path.dirname(db), 'set-aside', 'cut');
    fs.mkdirSync(aside, { recursive: true });
    fs.renameSync(db, path.join(aside, 'pof.db'));
    writePending(db, { name, askedAt: new Date().toISOString(), switching: { aside } });
    insideRepo(db);
    applyPendingRestore(db, open);
    applyPendingRestore(db, open);
    expect(words(db)).toEqual({ kept: 20 });
  });
});

describe('a lock left behind', () => {
  it('stops blocking once it is old, though its process id belongs to a live program again', async () => {
    const { db, name } = await withCopy();
    await requestRestore(name, db);
    const lock = path.join(copiesDir(db), 'restore.lock');
    fs.writeFileSync(lock, String(process.ppid));
    const old = new Date(Date.now() - UI_TIMEOUTS.restoreLockStale - 1000);
    fs.utimesSync(lock, old, old);
    applyPendingRestore(db, open);
    expect(words(db)).toEqual({ kept: 20 });
    expect(fs.existsSync(lock)).toBe(false);
  });
});
