/** Beats and items reported done need a proof that stands, on the tile, in the room, on the page and in the write's answer. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-prodproof-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { summarize } from '@/components/floor/plan/summary';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Page } from '@/lib/floor/read/l2';
import { FloorL0Schema, FloorL1Schema, FloorL2Schema, type L2Kind } from '@/lib/floor/types';
import { setProduction, type ProductionInput } from '@/lib/game-status/productionWrites';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'bell-fen', ROOT = path.join(TMP, 'games', G);
const read = (): FloorGame => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return g.data; };
const tile = (id: string) => { const l0 = FloorL0Schema.parse(buildL0(read())); return summarize(l0.areas.find((a) => a.id === id)!, l0.images); };
const room = (id: string) => FloorL1Schema.parse(buildL1(read(), id));
const page = (kind: L2Kind, key: string) => FloorL2Schema.parse(buildL2Page(read(), kind, key)).item as unknown as Record<string, unknown>;

const proven = { state: 'done' as const, proof: 'docs/run.log' }, said = { state: 'done' as const };
const gone = { state: 'done' as const, proof: 'docs/none.log' };
const production: ProductionInput = {
  acts: [
    { id: 'one', label: 'Act 1', beats: [{ label: 'Proven beat', ...proven }, { label: 'Said beat', ...said }] },
    { id: 'two', label: 'Act 2', beats: [{ label: 'All shown', ...proven }] },
  ],
  characters: [{ id: 'ines', name: 'Ines', acts: ['one'], facets: {
    visual: { items: [{ label: 'Model', ...proven }, { label: 'Portrait', ...gone }] },
    animation: { items: [{ label: 'Walk', ...proven }] },
    sound: { items: [{ label: 'Steps', ...said }] },
  } }],
  inventory: [{ id: 'props', room: 'art', kind: 'props', label: 'Props', items: [
    { name: 'Lantern', ...proven }, { name: 'Pike', ...said }, { name: 'Net', state: 'partial' }, { name: 'Lost', ...proven, image: { path: 'art/gone.png' } },
  ] }],
};

beforeAll(() => {
  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs', 'run.log'), 'x');
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Bell Fen', engine: { kind: 'unity' } }));
  expect(registerGame(ROOT)).toMatchObject({ ok: true });
  expect(setMeta(G, { pitch: 'A fen.' })).toMatchObject({ ok: true });
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('the write', () => {
  it('lists what is recorded and not proven, also when nothing changed', () => {
    const first = setProduction(G, production);
    const words = first.ok ? first.data.notProven : '';
    expect(words).toContain('Recorded, but 4 reported done are not proven: act "one" beat "Said beat": names no file;');
    expect(words).toContain('character "ines" visual "Portrait": the file is not there: docs/none.log');
    expect(words).toContain('"props" item "Pike": names no file');
    const again = setProduction(G, production);
    expect(again).toMatchObject({ ok: true, data: { changed: [], notProven: words } });
  });

  it('counts the rest when there are many', () => {
    const many = setProduction(G, { inventory: [{ id: 'many', room: 'art', kind: 'props', label: 'Many', items: Array.from({ length: 11 }, (_, i) => ({ name: `P${i}`, ...said })) }] });
    expect(many.ok && many.data.notProven).toContain('11 reported done are not proven');
    expect(many.ok && many.data.notProven).toContain('(and 3 more)');
    expect(setProduction(G, production).ok).toBe(true);
  });
});

describe('the reading', () => {
  it('keeps the correction above both, in the room, on the tile and on the page', () => {
    const rows = room('props').rows;
    expect(rows.map((r) => r.coverage.art)).toEqual(['done', 'reported', 'partial', 'partial']);
    expect(rows[1].detail?.art).toBe('No proof is named.');
    expect(rows[0].detail?.art).toBe('Shown by docs/run.log.');
    expect(tile('props')).toMatchObject({ sub: '1 of 4 done \u00b7 1 reported done', progress: { done: 1, reported: 1, partial: 2 } });
    expect(page('asset', 'props-2')).toMatchObject({ state: 'reported' });
    expect(page('asset', 'props-1')).toMatchObject({ state: 'done' });
  });

  it('rolls an act and a character up by the one rule', () => {
    const acts = room('acts').rows;
    expect(acts.map((r) => [r.id, r.coverage.beats])).toEqual([
      ['act:one', 'reported'], ['beat:one:1', 'done'], ['beat:one:2', 'reported'], ['act:two', 'done'], ['beat:two:1', 'done'],
    ]);
    expect(acts[2].detail?.beats).toBe('No proof is named.');
    expect(tile('acts')).toMatchObject({ sub: '2 acts \u00b7 2 built \u00b7 1 reported done', progress: { done: 2, reported: 1 } });
    expect(page('beat', 'beat:one:2')).toMatchObject({ state: 'reported', why: 'No proof is named.' });
    expect(page('questmap', 'act:one').nodes).toMatchObject([{ state: 'done' }, { state: 'reported', why: 'No proof is named.' }]);

    // The map opens the file a beat's proof names, as the beat's own page does; nothing where none is named.
    const nodes = page('questmap', 'act:one').nodes as { open?: unknown }[];
    expect(nodes[0].open).toMatchObject({ name: 'run.log' });
    expect(nodes[0].open).toEqual(page('beat', 'beat:one:1').open);
    expect(nodes[1].open).toBeUndefined();

    const ines = room('characters').rows[0];
    expect(ines.coverage).toMatchObject({ art: 'reported', animations: 'done', audio: 'reported' });
    expect(ines.detail?.art).toBe('Model: done; Portrait: reported done, not proven: the file is not there: docs/none.log');
    expect(tile('characters')).toMatchObject({ sub: '2 of 4 art, motion and sound items done \u00b7 2 reported done', progress: { done: 2, reported: 2 } });
    const stages = page('character', 'ines').pipeline as { key: string; state: string; bullets?: { text: string; source: string }[] }[];
    const at = (key: string) => stages.find((s) => s.key === key)!;
    expect([at('ingame').state, at('animation').state]).toEqual(['reported', 'done']);
    expect(at('ingame').bullets?.[1]).toEqual({ text: 'reported \u00b7 Portrait', source: 'Reported done. Not proven: the file is not there: docs/none.log.' });
    // A voice with no recording is not finished, whatever the list says.
    expect(at('voice').state).toBe('partial');
  });

  it('reads a proof that appears, with no write in between', () => {
    fs.writeFileSync(path.join(ROOT, 'docs', 'none.log'), 'x');
    expect(room('characters').rows[0].coverage.art).toBe('done');
    fs.rmSync(path.join(ROOT, 'docs', 'none.log'));
  });
});
