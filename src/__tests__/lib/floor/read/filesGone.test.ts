/** An imported file that is gone is not counted as there, anywhere; a folder that can not be reached is not "gone". */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-gone-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { StatusSnapshotSchema } from '@pof-std/contracts';
import { floorGame, type FloorGame, type FloorGameOpts } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Page } from '@/lib/floor/read/l2';
import { pofGameDir } from '@/lib/floor/read/places';
import { FloorL0Schema, FloorL1Schema, FloorL2Schema } from '@/lib/floor/types';
import type { PipelineItem } from '@/lib/floor/model/l2/pipeline';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { importAssets, setMeta } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'mill-pond', ROOT = path.join(TMP, 'games', G);
const put = (root: string, rel: string) => { const at = path.join(root, rel); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, 'x'); };
const ok = (r: { ok: boolean }) => expect(r).toMatchObject({ ok: true });
const read = (opts?: FloorGameOpts): FloorGame => { const g = floorGame(G, opts); if (!g.ok) throw new Error(g.error.error); return g.data; };
const tile = (game: FloorGame) => FloorL0Schema.parse(buildL0(game)).areas.find((a) => a.id === 'asset-files')!.metrics.map((m) => [m.label, m.value]);
const room = (game: FloorGame) => FloorL1Schema.parse(buildL1(game, 'asset-files'));
const assets = (places?: { gameRoot: string | null }) => StatusSnapshotSchema.parse(buildSnapshot(G, new Date(), places ? { places } : {})).assets;

beforeAll(() => {
  for (const f of ['art/wheel.png', 'art/sluice.png', 'art/heron.png']) put(ROOT, f);
  put(pofGameDir(G), 'concepts/wheel.png');
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Mill Pond', engine: { kind: 'unity' } }));
  ok(registerGame(ROOT));
  ok(setMeta(G, { pitch: 'A mill.' }));
  ok(importAssets(G, [
    { id: 'art/wheel.png', name: 'Wheel', category: 'Props' }, { id: 'art/sluice.png', name: 'Sluice', category: 'Props' },
    { id: 'art/heron.png', name: 'Heron', category: 'Life' }, { id: 'concepts/wheel.png', name: 'Wheel sketch', category: 'Concept' },
    { id: 'art/never.png', name: 'Never there' },
  ]));
  fs.unlinkSync(path.join(ROOT, 'art/sluice.png'));
  fs.unlinkSync(path.join(ROOT, 'art/heron.png'));
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

it('the tile, the room and the snapshot count the gone files apart', () => {
  expect(tile(read())).toEqual([['in the game', 1], ['kept by Poof', 1], ['in neither folder', 1], ['not there any more', 2]]);
  const l1 = room(read());
  expect((l1.groups as { counts: Record<string, number> }).counts).toEqual({ 'In the game': 1, 'Kept by Poof': 1, 'In neither folder': 1, 'Not there any more': 2 });
  expect(l1.note).toContain('5 files, 2 of them are not there any more.');
  expect(assets()).toEqual({ total: 5, gone: 2, inNeither: 1, byStage: { unknown: 2 }, byCategory: { Props: 1, Concept: 1 } });
});

it('with the game folder out of reach nothing of the game is called gone', () => {
  const away = read({ root: null });
  expect(tile(away)).toEqual([['in the game', 0], ['kept by Poof', 1], ['not known (game folder not reached)', 4]]);
  const l1 = room(away);
  expect((l1.groups as { counts: Record<string, number> }).counts).toEqual({ 'Kept by Poof': 1, 'Not known': 4 });
  expect(l1.note).not.toContain('not there any more');
  expect(l1.note).toContain('4 of the 5 files can not be checked');
  expect(l1.rows.filter((r) => r.coverage.file === 'unknown')).toHaveLength(4);
  const wheel = l1.rows.find((r) => r.name === 'Wheel')!;
  expect(wheel).toMatchObject({ sinceImport: 'Not known' });
  const page = FloorL2Schema.parse(buildL2Page(away, 'pipeline', `asset-files.${wheel.id}`)).item as unknown as PipelineItem;
  expect(page.state).toBeUndefined();
  expect(page.stands).toContain('can not be reached');
  expect(assets({ gameRoot: null })).toMatchObject({ total: 5, notKnown: 4, byCategory: { Props: 2, Life: 1, Concept: 1 } });
});

it('a read that does not ask for files counts the imports and looks at none', () => {
  expect(read().snapshot?.assets).toEqual({ total: 5, byStage: { unknown: 5 }, byCategory: { Props: 2, Life: 1, Concept: 1, unknown: 1 } });
});
