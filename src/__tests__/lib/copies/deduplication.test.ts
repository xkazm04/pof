import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import { corruptHeader, folderBytes, makeDb } from '@/__tests__/lib/copies/fixture';
import { copiesDir, listCopies } from '@/lib/copies/folder';
import { makeCopy } from '@/lib/copies/make';
import { copyNow } from '@/lib/copies/service';

const unchanged = { ok: true, data: { made: false, why: 'unchanged' } };
const made = { ok: true, data: { made: true } };

function edit(file: string, ...words: string[]): void {
  const db = new Database(file);
  try {
    const update = db.prepare('UPDATE answers SET word = ? WHERE id = 1');
    for (const word of words) update.run(word);
  } finally {
    db.close();
  }
}

it.each([1, 2000])('keeps only the original automatic copy after reverting an answer in %i rows', async (rows) => {
  const file = makeDb(rows);
  expect(await copyNow('start', file)).toMatchObject(made);
  const before = folderBytes(file);
  edit(file, 'changed', 'kept');
  expect(await copyNow('daily', file)).toEqual(unchanged);
  expect(folderBytes(file)).toEqual(before);
  expect(fs.readdirSync(copiesDir(file))).toHaveLength(2);
});

it('keeps a changed answer even at the same row count, then compares against that newest good copy', async () => {
  const file = makeDb(1);
  expect(await copyNow('start', file)).toMatchObject(made);
  edit(file, 'KEPT');
  expect(await copyNow('daily', file)).toMatchObject(made);
  expect(await copyNow('daily', file)).toEqual(unchanged);
  edit(file, 'kept');
  expect(await copyNow('daily', file)).toMatchObject(made);
  expect(listCopies(file)).toHaveLength(3);
});

it('skips a damaged newer copy when looking for the last good copy', async () => {
  const file = makeDb(1);
  expect(await copyNow('start', file)).toMatchObject(made);
  edit(file, 'changed');
  expect(await copyNow('daily', file)).toMatchObject(made);
  corruptHeader(path.join(copiesDir(file), listCopies(file)[0].name));
  edit(file, 'kept');
  const before = folderBytes(file);
  expect(await copyNow('daily', file)).toEqual(unchanged);
  expect(folderBytes(file)).toEqual(before);
});

it('keeps a fresh copy when the only previous copy is damaged', async () => {
  const file = makeDb(1);
  expect(await copyNow('start', file)).toMatchObject(made);
  corruptHeader(path.join(copiesDir(file), listCopies(file)[0].name));
  expect(await copyNow('daily', file)).toMatchObject(made);
});

it('keeps no automatic copy of an empty database', async () => {
  const file = makeDb(0);
  expect(await copyNow('start', file)).toEqual({ ok: true, data: { made: false, why: 'empty' } });
  expect(listCopies(file)).toEqual([]);
});

it('keeps a forced copy even when the data matches', async () => {
  const file = makeDb(1);
  expect(await copyNow('start', file)).toMatchObject(made);
  expect(await makeCopy({
    dbPath: file, reason: 'asked', force: true, open: (name, options) => new Database(name, options),
  })).toMatchObject(made);
  expect(listCopies(file)).toHaveLength(2);
});
