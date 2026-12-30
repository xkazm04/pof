import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import { doorsOf } from '@/components/floor/rooms/model/doors';
import { CARRY_ROOM } from '@/components/series/links';
import { floorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { FloorL0Schema, FloorL1Schema } from '@/lib/floor/types';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { setCanon, setSeries } from '@/lib/series/seriesWrites';

it('draws Carries over only for a series member, with the same counts in its room and a door to its part', () => {
  const db = new Database(':memory:');
  try {
    ensureStatusTables(db);
    const game = () => {
      const read = floorGame('gtai', { db, root: null, snapshot: null });
      if (!read.ok) throw new Error(read.error.error);
      return read.data;
    };
    expect(buildL0(game()).areas.some(({ id }) => id === CARRY_ROOM)).toBe(false);
    expect(setSeries('shore', { series: { title: 'The Shore', parts: [
      { game: 'pof', label: 'Part one', place: 'main' }, { game: 'gtai', label: 'Part two', place: 'main' },
    ] } }, { db }).ok).toBe(true);
    expect(setCanon('shore', { entries: [{
      id: 'flood', kind: 'event', says: 'The harbour flooded.', since: 'pof', about: [], weight: 'open',
      from: { game: 'pof', node: 'event:flood' }, quote: 'The harbour flooded.',
    }] }, { db }).ok).toBe(true);
    const l0 = FloorL0Schema.parse(buildL0(game()));
    const room = FloorL1Schema.parse(buildL1(game(), CARRY_ROOM));
    const metrics = l0.areas.find(({ id }) => id === CARRY_ROOM)?.metrics ?? [];
    expect(metrics.map(({ label, value }) => [label, value])).toEqual([['kept', 0], ['against', 0], ['not said', 1]]);
    expect(room.facts?.map(({ label, value }) => [label, value])).toEqual(metrics.map(({ label, value }) => [label, value]));
    expect(doorsOf(l0, 'gtai', CARRY_ROOM)).toMatchObject([{ label: 'Open the series', href: '/series/shore?part=gtai' }]);
  } finally { db.close(); }
});
