// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { floorGame } from '@/lib/floor/read/game';
import { buildL1 } from '@/lib/floor/read/l1';
import { armsPages } from '@/lib/floor/read/l2/arms';
import { characterPages } from '@/lib/floor/read/l2/character';
import { buildDirectory } from '@/lib/floor/read/l2/directory';
import { l2Ctx } from '@/lib/floor/read/l2/entry';
import { armsNames, characterNames, questmapNames, zoneNames } from '@/lib/floor/read/l2/names';
import { questmapPages } from '@/lib/floor/read/l2/questmap';
import { zonePages } from '@/lib/floor/read/l2/zone';
import { FloorDirectorySchema } from '@/lib/floor/model/directory';
import { storeRecords } from './recordRows';

storeRecords();

const PAIRS = [['character', characterNames, characterPages], ['zone', zoneNames, zonePages], ['arms', armsNames, armsPages], ['questmap', questmapNames, questmapPages]] as const;

for (const id of ['pof', 'gtai'] as const) {
  const g = floorGame(id);
  if (!g.ok) throw new Error(g.error.error);
  const game = g.data; const ctx = l2Ctx(game);
  describe(`${id}: the cheap lists`, () => {
    it.each(PAIRS)('%s names exactly the pages its builder builds', (_, names, pages) => {
      expect(names(ctx).map(({ kind, key, from }) => ({ kind, key, from }))).toEqual(pages(ctx).map(({ kind, key, from }) => ({ kind, key, from })));
    });
    it('the directory carries the rooms\u2019 own titles, names, pictures and order', () => {
      const dir = FloorDirectorySchema.parse(buildDirectory(game));
      expect(Object.keys(dir.rows).length).toBeGreaterThan(0);
      for (const [node, rows] of Object.entries(dir.rows)) {
        const l1 = buildL1(game, node);
        if (!l1) continue;
        const listed = new Set(Object.keys(dir.index[node]));
        const want = l1.rows.filter((r) => listed.has(r.id)).map((r) => (typeof r.image === 'string' ? [r.id, r.name, r.image] : [r.id, r.name]));
        expect({ node, title: dir.rooms[node], rows: rows.slice(0, want.length) }).toEqual({ node, title: l1.title, rows: want });
        expect(rows).toHaveLength(listed.size);
      }
    });
  });
}
