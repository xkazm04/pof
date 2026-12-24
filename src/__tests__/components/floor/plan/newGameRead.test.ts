/** A registered game with nothing written reads as blank, and stops being blank with its first fact. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-new-game-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { planIsBlank } from '@/components/floor/plan/NewGame';
import { floorGame } from '@/lib/floor/read/game';
import { buildHall } from '@/lib/floor/read/hall';
import { buildL0 } from '@/lib/floor/read/l0';
import { setMeta } from '@/lib/game-status/writes';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'blank-slate', ROOT = path.join(TMP, 'games', G);
const read = () => {
  const g = floorGame(G);
  if (!g.ok) throw new Error(g.error.error);
  return { l0: buildL0(g.data), hall: buildHall(g.data, { demo: false, lanes: (id) => ({ gameId: id, readAt: '', configured: false, reason: 'none', roots: [] }) }) };
};
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

it('is blank until the first fact', () => {
  fs.mkdirSync(ROOT, { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Blank Slate', engine: { kind: 'godot' } }));
  expect(registerGame(ROOT)).toMatchObject({ ok: true });
  const before = read();
  expect(planIsBlank(before.l0)).toBe(true);
  const h = before.hall;
  expect([h.decisions, h.explorations, h.voice, h.operations].map((x) => x.length)).toEqual([0, 0, 0, 0]);
  expect(h.agents.measured.value).toBe(0);
  expect(setMeta(G, { pitch: 'A first word.' })).toMatchObject({ ok: true });
  expect(planIsBlank(read().l0)).toBe(false);
});
