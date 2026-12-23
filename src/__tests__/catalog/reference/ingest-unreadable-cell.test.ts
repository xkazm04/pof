// One cell a mapping can not decode refuses ITS table, with the file, row and column named. It used to throw out of the
// whole run: every other table of the source stayed unread and no run was recorded.
import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3';
import { ingestSourceFromDir } from '@/lib/catalog/reference/ingestSource';
import { listRuns, listWrappers } from '@/lib/catalog/reference/wrappers-db';
import { DIABLO1 } from '@/lib/catalog/reference/sources';

const SPRITES = 'missiles/missile_sprites.tsv';
const SPELLS = 'spells/spelldat.tsv';
const colsOf = (file: string) => Object.keys(DIABLO1.tables.find((t) => t.file === file)!.map);
const tsv = (cols: string[], rows: Record<string, string>[]) =>
  [cols.join('\t'), ...rows.map((r) => cols.map((c) => r[c] ?? '').join('\t'))].join('\n');
const sixteen = Array.from({ length: 16 }, (_, i) => i).join(',');
const sprite = (id: string, numFrames: string) => ({ id, width: '1', width2: '0', numFrames, frameDelay: sixteen, frameLength: sixteen });

function ingest(files: Record<string, string>) {
  const db = new Database(':memory:');
  const readFile = (p: string) => {
    const hit = Object.keys(files).find((f) => p.replace(/\\/g, '/').endsWith(f));
    if (!hit) throw new Error('ENOENT');
    return files[hit];
  };
  return { db, summary: ingestSourceFromDir('diablo1', '/data', { db, readFile, now: 't0' }) };
}

describe('a cell the mapping can not decode', () => {
  it('refuses its own table by name and leaves the other tables ingested', () => {
    const { db, summary } = ingest({
      [SPRITES]: tsv(colsOf(SPRITES), [sprite('Arrow', '7'), sprite('Broken', 'seven')]),
      [SPELLS]: tsv(colsOf(SPELLS), [{ id: 'Firebolt', name: 'Firebolt', manaCost: '6' }]),
    });
    const refused = summary.tables.find((t) => t.file === SPRITES)!;
    expect(refused).toMatchObject({ status: 'refused', rows: 0 });
    expect(refused.refusal?.message).toBe(
      'missiles/missile_sprites.tsv, id=Broken, column "numFrames": integer decoder received "seven"',
    );
    expect(summary.tables.find((t) => t.file === SPELLS)).toMatchObject({ status: 'ingested', rows: 1 });
    expect(listWrappers(db, { sourceId: 'diablo1' }).map((w) => w.entity.id)).toEqual(['d1-Firebolt']);
    expect(listRuns(db, 'diablo1')).toHaveLength(1);
  });

  it('still ingests the same table when every cell reads', () => {
    const { summary } = ingest({ [SPRITES]: tsv(colsOf(SPRITES), [sprite('Arrow', '7')]) });
    expect(summary.tables.find((t) => t.file === SPRITES)).toMatchObject({ status: 'ingested', rows: 1 });
  });
});
