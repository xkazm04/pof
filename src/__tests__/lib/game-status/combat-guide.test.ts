/** The example an agent is shown (`poof_status_guide { topic: "combat" }`) is taken by the real writer and reaches the Combat lab. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-combat-guide-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { FloorCombatSchema } from '@/lib/floor/model/combat';
import { buildCombat } from '@/lib/floor/read/combat';
import { floorGame } from '@/lib/floor/read/game';
import { recordCombat } from '@/lib/game-status/combat';
import { setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { registerGame } from '@/lib/games/registered/registeredGames';

type Guide = { COMBAT_EXAMPLE: { file: string; content: object; call: { op: string } }; COMBAT_GUIDE: string };
const load = () => import(path.resolve(process.cwd(), 'tools/pof-mcp/src/tools/combatGuide.ts')) as Promise<Guide>;
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('the combat guide', () => {
  it('shows a file and a call that are taken as they stand', async () => {
    const id = 'arrow-hill', root = path.join(TMP, 'games', id), { COMBAT_EXAMPLE: example, COMBAT_GUIDE } = await load();
    fs.mkdirSync(path.join(root, path.dirname(example.file)), { recursive: true });
    fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id, title: 'Arrow Hill', engine: { kind: 'unity' } }));
    fs.writeFileSync(path.join(root, example.file), JSON.stringify(example.content));
    expect(registerGame(root)).toMatchObject({ ok: true });
    expect(setRecords(id, { collection: 'weapons', label: 'Weapons', records: [{ id: 'axe', name: 'Axe' }] })).toMatchObject({ ok: true });
    const call = Object.fromEntries(Object.entries(example.call).filter(([k]) => k !== 'op'));
    expect(recordCombat(id, call)).toMatchObject({ ok: true, data: { measured: 2, stillAlive: 1, notMeasured: 1 } });
    const game = floorGame(id);
    if (!game.ok) throw new Error(game.error.error);
    const c = FloorCombatSchema.parse(buildCombat(game.data));
    expect(c.notes).toEqual([]);
    expect(c.results[0]).toMatchObject({ ranAt: { from: 'file' }, views: [{ rows: [[1.4, 'alive'], [0.8, null]] }] });
    expect(c.results[0].weapons[1].page).toEqual({ room: 'weapons', kind: 'pipeline', key: 'weapons.axe' });
    for (const word of ['pof.combat/1', 'record', 'seconds', 'from', 'ranAt', 'removeCombat', 'LEFT OUT', 'NEW file']) expect(COMBAT_GUIDE).toContain(word);
  });
});
