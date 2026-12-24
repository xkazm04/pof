/**
 * One part of a record handed to a thought: a box, a rule or a failed check of a diagram, read from the page the server
 * builds, refused when it is gone, named to the worker with the link that opens it. Built-in game `pof` on the
 * per-worker test database; the runner is a double, nothing starts.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/dispatch/runner', () => ({
  startThought: () => ({ ok: false, error: 'not started in a test' }),
  continueThought: () => ({ ok: false, error: 'not started in a test' }),
  stopThought: async () => ({ ok: true, data: { stopped: true } }),
}));
vi.mock('@/lib/dispatch/recipes', () => ({ defaultRecipe: () => null, gameRecipe: () => null, saveGameRecipe: () => ({ ok: false, error: 'no' }) }));

import { ThoughtRecordsSchema, type Thought, type ThoughtRecords } from '@pof-std/contracts';
import { POST as createPOST } from '@/app/api/games/[gameId]/thoughts/route';
import { handedView } from '@/lib/dispatch/handedView';
import { recordsSection } from '@/lib/dispatch/recordsBrief';
import { getThought, listLiveThoughts } from '@/lib/dispatch/thoughtStore';
import { partsOfPage } from '@/lib/floor/parts';
import { floorGame } from '@/lib/floor/read/game';
import { buildL2Page } from '@/lib/floor/read/l2';
import { setRecords } from '@/lib/game-status/records';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gate';
import { mintGateToken } from '@/lib/voice/gate';
import { emptyRecords, putRecord, putStep } from '../floor/read/recordRows';

const GAME = 'pof';
const ROOM = 'state-graph';
const PAGE = { kind: 'graph', key: 'anim-parts' };

const machine = (nodes: [string, string][], edges: [string, string, string?][]) => putStep(ROOM, PAGE.key, 'State Graph', {
  graph: { nodes: nodes.map(([id, label]) => ({ id, label })), edges: edges.map(([from, to, label]) => ({ from, to, label })) },
});
const NODES: [string, string][] = [['idle', 'Idle'], ['chase', 'Chase'], ['lost', 'Lost'], ['gone', 'Gone']];

const prevToken = process.env.POF_OPERATOR_TOKEN;
beforeAll(() => {
  delete process.env.POF_OPERATOR_TOKEN;
  emptyRecords();
  putRecord(ROOM, { id: PAGE.key, name: 'AM_Parts' });
  putRecord(ROOM, { id: 'anim-other', name: 'AM_Other' });
  machine(NODES, [['idle', 'chase', 'guard: HealthPct < 0.25'], ['chase', 'idle']]);
});
afterAll(() => { emptyRecords(); if (prevToken !== undefined) process.env.POF_OPERATOR_TOKEN = prevToken; });

type Env = { success: boolean; data?: Record<string, unknown>; error?: string };
const send = async (part: unknown, ids: string[] = [PAGE.key], more: object = {}) => {
  const body = { kind: 'other', text: 'Look at this', records: { room: ROOM, items: ids.map((id) => ({ id })), page: PAGE, ...(part ? { part } : {}), ...more } };
  const r = await createPOST(new NextRequest(`http://localhost/api/games/${GAME}/thoughts`, {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', host: 'localhost:3007', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', [STATUS_GATE_HEADER]: mintGateToken().token },
  }), { params: Promise.resolve({ gameId: GAME }) } as never);
  return { status: r.status, ...((await r.json()) as Env) };
};
const stored = (r: Env): ThoughtRecords => getThought(GAME, (r.data!.thought as Thought).id)!.records!;

describe('one part of a record', () => {
  it('is named from the server\u2019s page, and the brief says which, how to find it and where to see it', async () => {
    const records = stored(await send({ type: 'node', id: 'chase', name: 'whatever the page said' }));
    expect(records.part).toEqual({ type: 'node', id: 'chase', name: 'state Chase', detail: 'Its id in the diagram is chase.' });
    const brief = recordsSection(records, GAME).join('\n');
    expect(brief).toContain('one part of it, a box of its diagram: "state Chase"');
    expect(brief).toContain('"part":{"type":"node","id":"chase"');
    expect(brief).toContain(`at=${ROOM}/graph:${PAGE.key}&part=node:chase`);
  });

  it('a rule is named by the boxes it joins; a check says every box it is about', async () => {
    const rule = stored(await send({ type: 'rule', id: 'idle>chase' })).part!;
    expect(rule.name).toMatch(/^change Idle \u2192 Chase: /);
    expect(rule.detail).toContain('It goes from idle to chase; its rule: Health < 25%.');
    const check = stored(await send({ type: 'check', id: 'reach' })).part!;
    expect(check.name).toBe('check \u201CNever reached\u201D');
    expect(check.detail).toContain('It is about: Lost (lost), Gone (gone).');
  });

  it('refuses a part the page does not have now, a part of two records and a check that found nothing', async () => {
    const before = listLiveThoughts(GAME).length;
    expect((await send({ type: 'node', id: 'flee', name: 'state Flee' })).error).toContain('has no "state Flee" now');
    expect((await send({ type: 'check', id: 'back' })).status).toBe(400);
    expect((await send({ type: 'row', id: 'chase' })).status).toBe(400);
    expect((await send({ type: 'node', id: 'chase' }, [PAGE.key, 'anim-other'])).error).toContain('a part belongs to one record');
    expect(listLiveThoughts(GAME)).toHaveLength(before);
  });

  it('keeps a rule through a reorder; two rules alike are told apart only while their names match', async () => {
    machine(NODES, [['chase', 'idle'], ['idle', 'chase', 'guard: HealthPct < 0.25']]);
    expect((await send({ type: 'rule', id: 'idle>chase' })).status).toBe(200);
    machine(NODES, [['idle', 'chase', 'guard: HealthPct < 0.25'], ['idle', 'chase', 'guard: HealthPct > 0.25']]);
    const two = partsOfPage({ kind: 'graph', graph: { words: { node: 'state', edge: 'change' }, nodes: [], edges: [
      { id: 'e0', from: 'a', to: 'b', label: 'x < 1', kind: 'go' }, { id: 'e1', from: 'a', to: 'b', label: 'x > 1', kind: 'go' },
    ] } });
    expect(two.map((p) => [p.id, p.positional])).toEqual([['a>b>x-1>1', true], ['a>b>x-1>2', true]]);
    const id = 'idle>chase>health-25>1';
    expect((await send({ type: 'rule', id, name: 'change Idle \u2192 Chase: Something else' })).error).toContain('now');
    const named = stored(await send({ type: 'rule', id: 'idle>chase>health-25>1', name: 'change Idle \u2192 Chase: Health < 25%' }));
    expect(named.part!.id).toBe(id);
  });

  it('shows it in the Hall with the record, and an old thought without the field still reads', async () => {
    const records = stored(await send({ type: 'node', id: 'idle' }));
    const game = floorGame(GAME);
    if (!game.ok) throw new Error(game.error.error);
    expect(handedView(game.data, JSON.stringify(records))!.items[0]).toMatchObject({ part: { type: 'node', id: 'idle', name: 'state Idle' } });
    const old = { ...records, part: undefined };
    expect(ThoughtRecordsSchema.safeParse(JSON.parse(JSON.stringify(old))).success).toBe(true);
    expect(recordsSection(old, GAME).join('\n')).not.toContain('part=');
    expect(handedView(game.data, JSON.stringify(old))!.items[0]).not.toHaveProperty('part');
  });
});

describe('a row of a game\u2019s own record', () => {
  const OWN = 'gtai';
  const page = { kind: 'pipeline', key: 'lamps.lamp' };
  const write = (data: Record<string, unknown>) => expect(setRecords(OWN, { collection: 'lamps', label: 'Lamps', parts: ['Model'], by: 'test', records: [
    { id: 'lamp', name: 'Street lamp', data, parts: { Model: { state: 'partial', data: { open: ['Bevel the post'] } } } },
  ] })).toMatchObject({ ok: true });
  const ask = async (part: unknown) => {
    const r = await createPOST(new NextRequest(`http://localhost/api/games/${OWN}/thoughts`, {
      method: 'POST', body: JSON.stringify({ kind: 'other', text: 'Change this', records: { room: 'lamps', items: [{ id: 'lamp' }], page, part } }),
      headers: { 'Content-Type': 'application/json', host: 'localhost:3007', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', [STATUS_GATE_HEADER]: mintGateToken().token },
    }), { params: Promise.resolve({ gameId: OWN }) } as never);
    const body = (await r.json()) as Env;
    return { error: body.error, records: body.success ? getThought(OWN, (body.data!.thought as Thought).id)!.records! : undefined };
  };
  const itemNow = () => {
    const game = floorGame(OWN);
    if (!game.ok) throw new Error(game.error.error);
    return buildL2Page(game.data, page.kind, page.key)!.item;
  };

  it('is named from the stored record, in the record itself and in a step, and linked', async () => {
    write({ height: '4 m', light: 'warm' });
    const parts = partsOfPage(itemNow());
    const row = parts.find((p) => p.type === 'row' && p.name.includes('Light'))!;
    const stored = (await ask({ type: row.type, id: row.id })).records!;
    expect(stored.part).toMatchObject({ type: 'row', id: row.id, name: row.name });
    expect(stored.part!.detail).toContain('Light: warm');
    expect(recordsSection(stored, OWN).join('\n')).toContain('a row of its table');
    expect(recordsSection(stored, OWN).join('\n')).toContain('&part=row:');
    const step = parts.find((p) => p.detail?.startsWith('In the step \u201CModel\u201D') && p.type === 'row')!;
    expect((await ask({ type: 'row', id: step.id })).records!.part!.detail).toContain('Bevel the post');
  });

  it('is refused once the row is renamed or gone; a changed value keeps it', async () => {
    write({ height: '4 m', light: 'warm' });
    const row = partsOfPage(itemNow()).find((p) => p.type === 'row' && p.name.includes('Light'))!;
    write({ height: '4 m', light: 'cold' });
    expect((await ask({ type: 'row', id: row.id })).records!.part!.detail).toContain('Light: cold');
    write({ height: '4 m', glow: 'cold' });
    expect((await ask({ type: 'row', id: row.id, name: row.name })).error).toContain('now. Open the record again');
  });
});
