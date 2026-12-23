// @vitest-environment node
/** The Economy room of a game that keeps its records in catalogs: the flows its currencies have written, or the word that nobody has. */
import { beforeEach, describe, expect, it } from 'vitest';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Index, buildL2Page } from '@/lib/floor/read/l2';
import { FloorL1Schema, FloorL2Schema } from '@/lib/floor/types';
import { clearSteps, putStep, storeRecords } from './recordRows';

storeRecords();
beforeEach(clearSteps);
const pof = (): FloorGame => {
  const r = floorGame('pof', { now: new Date('2026-12-21T10:00:00.000Z'), root: null, snapshot: null });
  if (!r.ok) throw new Error(r.error.error);
  return r.data;
};
const area = (g: FloorGame) => buildL0(g).areas.find((a) => a.id === 'economy');

describe('money flows', () => {
  it('nobody has written are said to be missing, never invented', () => {
    const room = buildL1(pof(), 'economy');
    expect(area(pof())).toMatchObject({ state: 'partial', metrics: [{ label: 'progression curves', value: 1 }], note: 'Nobody has written yet where money comes from and where it goes' });
    expect(room).toMatchObject({ rows: [], economy: [], note: 'Nobody has written yet where money comes from and where it goes.' });
    expect(buildL2Index(pof()).economy).toBeUndefined();
  });

  it('a currency has written are the rows of the room, each with a page', () => {
    putStep('currencies', 'currency-gold', 'Balance', { balance: {
      faucetGoldPerHour: 1200, sinkGoldPerHour: 900,
      faucetLedger: [{ line: 'kill-drop', goldPerHour: 1000, sharePct: 83, intent: 'Fighting pays first.' }, { line: 'quest-reward', goldPerHour: 200 }, { line: 'no figure' }],
      sinkLedger: [{ line: 'repair', goldPerHour: 900 }],
    } });
    const g = pof(), room = FloorL1Schema.parse(buildL1(g, 'economy'));
    expect(area(g)?.metrics).toEqual([{ label: 'money flows', value: 3 }, { label: 'progression curves', value: 1 }]);
    expect(room.economy?.map((x) => [x.kind, x.name, x.value])).toEqual([
      ['currency', 'Gold', '1,200 gold earned and 900 gold spent in an hour'],
      ['source', 'Kills', '1,000 gold an hour, 83% of all it earns'], ['source', 'Quest rewards', '200 gold an hour'], ['sink', 'Repairs', '900 gold an hour'],
    ]);
    const index = buildL2Index(g).economy;
    expect(Object.keys(index)).toEqual(room.rows.map((r) => r.id));
    const page = FloorL2Schema.parse(buildL2Page(g, 'economy', room.rows[1].id));
    expect(page.item).toMatchObject({ title: 'Kills', item: 'source', record: { into: 'currency-gold', quote: 'Fighting pays first.', state: 'unknown' } });
  });
});
