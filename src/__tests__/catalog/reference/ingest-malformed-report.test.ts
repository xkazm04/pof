// A source row with the wrong number of cells is skipped. The run has to say which one, not only how many.
import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3';
import { ingestSourceFromDir } from '@/lib/catalog/reference/ingestSource';
import { DIABLO1 } from '@/lib/catalog/reference/sources';

const SPELLS = 'spells/spelldat.tsv';
const cols = Object.keys(DIABLO1.tables.find((t) => t.file === SPELLS)!.map);
const row = (id: string) => cols.map((c) => (c === 'id' || c === 'name' ? id : '')).join('\t');

function spellSummary(text: string) {
  const readFile = (p: string) => {
    if (!p.replace(/\\/g, '/').endsWith(SPELLS)) throw new Error('ENOENT');
    return text;
  };
  const summary = ingestSourceFromDir('diablo1', '/data', { db: new Database(':memory:'), readFile, now: 't0' });
  return summary.tables.find((t) => t.file === SPELLS)!;
}

describe('the ingest summary', () => {
  it('names the line and the cell counts of a skipped row', () => {
    const table = spellSummary([cols.join('\t'), row('Firebolt'), 'Short\trow', row('Fireball')].join('\n'));
    expect(table).toMatchObject({ rows: 2, malformed: 1 });
    expect(table.malformedRows).toEqual([`line 3: expected ${cols.length} cells, got 2 (Short row)`]);
  });

  it('lists five at most and leaves the field out when there is none', () => {
    const bad = Array.from({ length: 9 }, () => 'x\ty');
    const table = spellSummary([cols.join('\t'), row('Firebolt'), ...bad].join('\n'));
    expect(table.malformed).toBe(9);
    expect(table.malformedRows).toHaveLength(5);
    expect(spellSummary([cols.join('\t'), row('Firebolt')].join('\n'))).not.toHaveProperty('malformedRows');
  });
});
