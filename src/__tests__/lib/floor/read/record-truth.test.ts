/** A record's page says the same of each step on the overview and on its own panel, and no sentence contradicts its mark. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-truth-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { stepWhy } from '@/components/floor/l2/recordStatus';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL2Page } from '@/lib/floor/read/l2';
import { FloorL2Schema } from '@/lib/floor/types';
import type { AssetItem } from '@/lib/floor/model/l2/asset';
import type { PipelineItem } from '@/lib/floor/model/l2/pipeline';
import { removeRecords, setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { setProduction } from '@/lib/game-status/productionWrites';
import { importAssets, setMeta } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'salt-fen', ROOT = path.join(TMP, 'games', G);
const read = (): FloorGame => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return g.data; };
const item = (kind: string, key: string) => FloorL2Schema.parse(buildL2Page(read(), kind, key)).item as unknown;
const page = (key: string) => item('pipeline', key) as PipelineItem;
const ok = (r: { ok: boolean }) => { if (!r.ok) throw new Error(JSON.stringify(r)); };
const put = (rel: string) => { const at = path.join(ROOT, rel); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, 'x'); };

/** Every way a part can be reported: what it says, the mark it wears, and the words that must (and must not) stand. */
const CASES = [
  { part: 'Proven', given: { state: 'done', proof: 'docs/run.md' }, state: 'done', says: /^Shown by docs\/run\.md\.$/ },
  { part: 'Proven noted', given: { state: 'done', proof: 'docs/run.md', note: 'Tuned' }, state: 'done', says: /^Tuned\. Shown by docs\/run\.md\.$/ },
  { part: 'Bare', given: { state: 'done' }, state: 'reported', says: /^No proof is named\.$/ },
  { part: 'Bare noted', given: { state: 'done', note: 'Looks fine.' }, state: 'reported', says: /^Looks fine\. No proof is named\.$/ },
  { part: 'Lost proof', given: { state: 'done', proof: 'docs/none.md' }, state: 'reported', says: /^Not proven: the file is not there: docs\/none\.md\.$/ },
  { part: 'Words proof', given: { state: 'done', proof: 'I looked', note: 'Ok' }, state: 'reported', says: /^Ok\. Not proven: "I looked" names no file\.$/ },
  { part: 'Started', given: { state: 'partial' }, state: 'partial', says: /^Started\. What is still open is not recorded\.$/ },
  { part: 'Started noted', given: { state: 'partial', note: 'The edge is rough.' }, state: 'partial', says: /^The edge is rough\.$/ },
  { part: 'Later', given: { state: 'todo' }, state: 'missing', says: /^Not started\.$/ },
  { part: 'Never', given: { state: 'na' }, state: 'n/a', says: /^This one does not need it\.$/ },
  { part: 'Silent', given: undefined, state: 'unknown', says: /^Nobody has reported on it yet\.$/ },
] as const;

beforeAll(() => {
  put('docs/run.md');
  put('Assets/Props/boat.glb');
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Salt Fen', engine: { kind: 'unity' } }));
  ok(registerGame(ROOT));
  ok(setMeta(G, { pitch: 'A fen.' }));
  ok(setRecords(G, {
    collection: 'reeds', label: 'Reeds', parts: CASES.map((c) => c.part), by: 'ada',
    records: [{ id: 'all', name: 'All cases', parts: Object.fromEntries(CASES.flatMap((c) => (c.given ? [[c.part, c.given]] : []))) }],
  }));
  ok(setRecords(G, { collection: 'eels', label: 'Eels', records: [{ id: 'one', name: 'Eel', state: 'done' }, { id: 'two', name: 'Gone eel', summary: 'x' }], by: 'ada' }));
  ok(removeRecords(G, { collection: 'eels', ids: ['two'], reason: 'The game dropped it.', by: 'ada' }));
  ok(importAssets(G, [{ id: 'Assets/Props/boat.glb', name: 'Boat model' }, { id: 'Assets/Props/oar.glb', name: 'Oar model' }]));
  ok(setProduction(G, {
    inventory: [{ id: 'props', room: 'art', kind: 'props', label: 'Props', items: [
      { name: 'Boat', state: 'done', proof: 'docs/run.md', image: { asset: 'Assets/Props/boat.glb' } },
      { name: 'Oar', state: 'done', image: { asset: 'Assets/Props/oar.glb' } },
    ] }],
  }));
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('a step', () => {
  it.each(CASES)('$part: one state, one reason, on the overview and on its panel', (c) => {
    const step = page('reeds.all').steps.find((s) => s.name === c.part)!;
    expect(step.state).toBe(c.state);
    // The overview list and the step's panel both draw `stepWhy`.
    expect(stepWhy(step)).toMatch(c.says);
    expect(step.reported?.words ?? 'Reported by ada on 1 Jan 2000.').toMatch(/^Reported by ada on \d+ \w+ \d{4}\.$/);
    expect(step.reported?.proven ?? false).toBe(c.state === 'done');
    if (c.state !== 'done') expect(stepWhy(step)).not.toMatch(/Shown by|^Done/);
  });
});

describe('the record', () => {
  it('says who reported it and when', () => {
    expect(page('reeds.all').written).toMatch(/^Reported by ada on \d+ \w+ \d{4}\.$/);
    expect(page('eels.one').written).toMatch(/^Reported by ada on /);
  });
  it('that was removed says so, when and why', () => {
    const gone = page('eels.two');
    expect(gone.title).toBe('Gone eel');
    expect(gone.stands).toMatch(/^This record was removed on \d+ \w+ \d{4}\. The reason given: The game dropped it\.$/);
    expect(buildL2Page(read(), 'pipeline', 'eels.never')).toBeNull();
  });
});

describe('a picture that is a model', () => {
  it('is shown as what it is, and only a file that is gone is called gone', () => {
    const boat = item('asset', 'props-1') as AssetItem, oar = item('asset', 'props-2') as AssetItem;
    expect(boat.named).toBeUndefined();
    expect(boat.instead).toBe('What this item names as its picture is a 3D model: Assets/Props/boat.glb.');
    expect(boat.show?.[0]).toMatchObject({ kind: 'model', path: 'Assets/Props/boat.glb' });
    expect(boat.checks.find((c) => c.measured)).toMatchObject({ state: 'done', why: 'Shown by docs/run.md.' });
    expect(oar.named).toBe('Assets/Props/oar.glb');
  });
});

describe('a lost list of steps', () => {
  it('is called that, and the parts stand as they are', () => {
    getStatusDb().prepare("UPDATE gs_collections SET parts_json = '{' WHERE game_id = ? AND id = 'reeds'").run(G);
    const p = page('reeds.all');
    expect(p.stands).toBe('The list of steps of this collection can not be read. Ask the agent to write it again.');
    expect(p.steps.map((s) => s.name)).toContain('proven');
    expect(p.steps.filter((s) => s.extra)).toEqual([]);
  });
});
