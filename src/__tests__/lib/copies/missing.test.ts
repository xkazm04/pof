/** A database that is gone where safe copies exist is written down before an empty one is made. */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { listCopies } from '@/lib/copies/folder';
import { readMissing } from '@/lib/copies/missing';
import { makeDb, write } from './fixture';

const env = process.env.POF_DB_PATH;
afterEach(() => { process.env.POF_DB_PATH = env; vi.resetModules(); });

/** A process of its own: `db.ts` reads the path when it is loaded. */
async function start(file: string) {
  process.env.POF_DB_PATH = file;
  vi.resetModules();
  delete (globalThis as { __pofRestoreHeld?: boolean }).__pofRestoreHeld;
  const db = await import('@/lib/db');
  return { db, service: await import('@/lib/copies/service') };
}

describe('a missing database', () => {
  it('on a new computer is made and nothing is said', async () => {
    const file = path.join(makeTempDir('pof-new-'), 'pof.db');
    const { db, service } = await start(file);
    db.getDb().close();
    expect(fs.existsSync(file)).toBe(true);
    expect(service.copiesStatus(true, file).missing).toBeNull();
  });

  it('where copies are kept is said until the owner chooses, and nothing is lost', async () => {
    const file = makeDb(20);
    const first = await start(file);
    expect((await first.service.copyNow('asked', file)).ok).toBe(true);
    const [copy] = listCopies(file);
    fs.rmSync(file);
    fs.writeFileSync(`${file}-wal`, 'left over');

    const { db, service } = await start(file);
    expect(service.copiesStatus(true, file)).toMatchObject({ database: { state: 'missing' }, missing: { copy: { name: copy.name } } });
    const open = db.getDb();
    expect(service.copiesStatus(true, file)).toMatchObject({ database: { state: 'ok' }, missing: { copy: { name: copy.name } } });
    const aside = path.join(path.dirname(file), 'set-aside');
    expect(fs.readFileSync(path.join(aside, fs.readdirSync(aside)[0], 'pof.db-wal'), 'utf8')).toBe('left over');
    expect(listCopies(file).map((c) => c.name)).toContain(copy.name);

    expect(service.startEmpty(file).ok).toBe(true);
    expect(readMissing(file)).toBeNull();
    open.close();
  });

  it('is no longer said after that copy was restored', async () => {
    const file = makeDb(20);
    await (await start(file)).service.copyNow('asked', file);
    fs.rmSync(file);
    const lost = await start(file);
    const empty = lost.db.getDb();
    expect(readMissing(file)).not.toBeNull();
    expect((await lost.service.requestRestore(readMissing(file)!.copy!.name, file)).ok).toBe(true);
    empty.close();
    const after = await start(file);
    const restored = after.db.getDb();
    expect(restored.prepare('SELECT COUNT(*) AS c FROM answers').get()).toEqual({ c: 20 });
    expect(readMissing(file)).toBeNull();
    restored.close();
    write(file, 'more');
  });
});
