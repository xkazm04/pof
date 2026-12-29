import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import { makeDb } from '@/__tests__/lib/copies/fixture';
import { copyNow, copiesStatus } from '@/lib/copies/service';

it('keeps only one copy when an owner changes a saved answer and changes it back between starts', async () => {
  const file = makeDb(1);
  expect(await copyNow('start', file)).toMatchObject({ ok: true, data: { made: true } });

  const db = new Database(file);
  try {
    const edit = db.prepare('UPDATE answers SET word = ? WHERE id = 1');
    edit.run('changed');
    edit.run('kept');
  } finally {
    db.close();
  }

  expect((await copyNow('start', file)).ok).toBe(true);
  expect(copiesStatus(true, file).copies).toHaveLength(1);
});
