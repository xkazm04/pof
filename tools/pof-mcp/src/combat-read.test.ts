import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS } from './tools/index.js';
import { COMBAT_SHOWN } from './tools/combatRead.js';
import type { PofClient } from './pofClient.js';

/** `poof_status_get { part: "combat" }` and `readFromGame` of part rooms, over a mocked Poof. */

const get = TOOLS.find((t) => t.name === 'poof_status_get')!;
const mock = (answer: (path: string) => unknown) => ({ get: async (path: string) => answer(path), post: async () => { throw new Error('a read'); } }) as unknown as PofClient;

const side = (p: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${p}${i}`, name: `${p.toUpperCase()}${i}` }));
const rows = Array.from({ length: 100 }, (_, i) => Array.from({ length: 100 }, (_, j) => (i === 0 && j === 0 ? 'alive' : i === 0 && j === 1 ? null : 1)));
const COMBAT = {
  gameId: 'demo', sessions: [{ title: 'Range' }], arena: [], notes: [],
  results: [
    { id: 'now', title: 'Now', file: 'a.json', ranAt: null, limit: 30, older: ['Changed.'], weapons: side('w', 100), enemies: side('e', 100), views: [{ label: 'Every fight', rows }], unmeasured: { weapons: ['New'], enemies: [] } },
    { id: 'old', title: 'Old', file: 'b.json', ranAt: null, limit: 30, older: [], weapons: side('w', 1), enemies: side('e', 1), views: [{ label: 'Every fight', rows: [[2]] }], unmeasured: { weapons: [], enemies: [] } },
  ],
};
const read = (args: Record<string, unknown>) => get.handler({ gameId: 'demo', part: 'combat', ...args }, mock(() => COMBAT)) as Promise<any>;

test('the overview counts and never carries the grid', async () => {
  const r = await read({});
  assert.deepEqual(r.tests[0].grids, [{ from: 'Every fight', measured: 9998, stillAlive: 1, notMeasured: 1 }]);
  assert.equal(r.tests[0].weapons.shown.length, COMBAT_SHOWN);
  assert.deepEqual(r.tests[0].mayBeOld, ['Changed.']);
  assert.deepEqual(r.tests[0].notInTheTest.weapons, ['New']);
  assert.ok(JSON.stringify(r).length < 4000, `${JSON.stringify(r).length} characters`);
});

test('an id gives one row of the newest test, with the three kinds of pair apart, and names the older tests', async () => {
  const r = await read({ id: 'w0' });
  assert.equal(r.rows.length, 1);
  const s = r.rows[0].grids[0].seconds;
  assert.deepEqual([s.e0, s.e1, s.e2], ['still alive', 'not measured', 1]);
  assert.deepEqual(r.alsoInTests, ['old']);
  assert.equal((await read({ id: 'e1' })).rows[0].grids[0].seconds.w0, 'not measured');
  await assert.rejects(read({ id: 'nobody' }), /no weapon or enemy "nobody"/);
});

test('a game with none says how to record one', async () => {
  const r = await get.handler({ gameId: 'demo', part: 'combat' }, mock(() => null)) as any;
  assert.match(r.note, /topic: "combat"/);
});

test('part rooms says which of quests, enemies and abilities Poof reads from the game, and says when it can not tell', async () => {
  const areas = [
    { id: 'enemies', source: 'combat lab (GET /api/games/demo/combat-lab) tables.enemies' }, { id: 'quests', source: 'catalog quests' },
    { id: 'codex', source: 'quest ledger (x)' },
  ];
  const rooms = (floor: () => unknown) => get.handler({ gameId: 'demo', part: 'rooms' }, mock((p) => (p.endsWith('/floor') ? floor() : { gameId: 'demo' }))) as Promise<any>;
  assert.deepEqual((await rooms(() => ({ areas }))).readFromGame, ['enemies']);
  assert.deepEqual((await rooms(() => ({ areas: [] }))).readFromGame, []);
  const lost = await rooms(() => { throw new Error('boom'); });
  assert.equal(lost.readFromGame, undefined);
  assert.match(lost.readFromGameUnknown, /boom/);
});
