/**
 * Envelope smoke tests for the project-status routes (the `decisions-gate.test.ts` pattern: call the handlers
 * with a `NextRequest`). Uses the built-in game `gtai` so `/write` resolves it, in a DB of its own: the worker's DB
 * is shared, and another suite in the same worker may have onboarded `gtai` already.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-vitest/status-routes-${process.pid}-${Date.now()}/pof.db`;
});
import { NextRequest } from 'next/server';
import { GET as statusGET } from '@/app/api/games/[gameId]/status/route';
import { GET as gateGET } from '@/app/api/games/[gameId]/status/gate/route';
import { POST as actionsPOST } from '@/app/api/games/[gameId]/status/actions/route';
import { POST as writePOST } from '@/app/api/games/[gameId]/status/write/route';
import { GET as inboxGET } from '@/app/api/games/[gameId]/status/inbox/route';
import { POST as ackPOST } from '@/app/api/games/[gameId]/status/inbox/ack/route';
import { GET as streamGET } from '@/app/api/games/[gameId]/status/stream/route';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gate';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { mintGateToken } from '@/lib/voice/gate';

const GAME = 'gtai';
const ctx = (gameId = GAME) => ({ params: Promise.resolve({ gameId }) });
const BROWSER = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' };

const req = (url: string, body?: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`http://localhost/api/games/${GAME}/status${url}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
type Env = { success: boolean; data?: Record<string, unknown>; error?: string };
const json = async (r: Response) => (await r.json()) as Env;

const prevToken = process.env.POF_OPERATOR_TOKEN;
beforeAll(() => { delete process.env.POF_OPERATOR_TOKEN; });
afterAll(() => { if (prevToken !== undefined) process.env.POF_OPERATOR_TOKEN = prevToken; });

describe('project status routes', () => {
  it('GET is a 404 envelope before anything is written, and for a malformed id', async () => {
    const r = await statusGET(req(''), ctx('gs-route-never-written'));
    expect(r.status).toBe(404);
    expect(await json(r)).toMatchObject({ success: false });
    expect((await statusGET(req(''), ctx('Not An Id'))).status).toBe(404);
  });

  it('write: refuses a cross-origin caller, an unknown op, an unknown game, and an unknown dimension', async () => {
    expect((await writePOST(req('/write', { op: 'setMeta', pitch: 'x' }, { origin: 'https://evil.example' }), ctx())).status).toBe(403);
    expect((await writePOST(req('/write', { op: 'dropTables' }), ctx())).status).toBe(400);
    expect((await writePOST(req('/write', { op: 'setMeta', pitch: 'x' }), ctx('gs-not-registered'))).status).toBe(404);
    const bad = await writePOST(req('/write', { op: 'writeDecision', dimension: 'play.ghost', action: 'propose', proposal: 'x' }), ctx());
    expect(bad.status).toBe(400);
    expect((await json(bad)).error).toMatch(/unknown dimension/);
  });

  it('write onboards the game; GET then returns the snapshot envelope', async () => {
    const m = await writePOST(req('/write', { op: 'setMeta', pitch: 'A heist game in a riso city.', engine: 'Godot' }), ctx());
    expect(m.status).toBe(200);
    expect((await json(m)).data).toMatchObject({ onboarded: true });
    const d = await writePOST(req('/write', { op: 'writeDecision', dimension: 'ship.price', action: 'propose', proposal: 'Fixed price' }), ctx());
    expect((await json(d)).data).toMatchObject({ dimension: 'ship.price', state: 'proposed' });
    const s = await json(await statusGET(req(''), ctx()));
    expect(s.success).toBe(true);
    expect(s.data).toMatchObject({ format: 'pof.status-snapshot/4', gameId: GAME, meta: { pitch: 'A heist game in a riso city.' } });
  });

  it('write: setView lands in the snapshot; a refused view answers 400 with the reason', async () => {
    const room = [{ type: 'figure', value: 'Godot 4.7', label: 'Engine' }];
    const ok = await writePOST(req('/write', { op: 'setView', target: 'tech', room }), ctx());
    expect(ok.status).toBe(200);
    expect((await json(ok)).data).toMatchObject({ target: 'tech', cleared: false });
    const s = await json(await statusGET(req(''), ctx()));
    expect((s.data?.views as Record<string, unknown>).tech).toMatchObject({ room, by: 'Claude Code' });
    const bad = await writePOST(req('/write', { op: 'setView', target: 'story.cast', room }), ctx());
    expect(bad.status).toBe(400);
    expect((await json(bad)).error).toMatch(/a decision view has no room/);
  });

  it('the gate mints only for a browser, and an action needs the page token', async () => {
    expect((await gateGET(req('/gate'), ctx())).status).toBe(403);
    const body = { kind: 'answer', dimension: 'ship.price', value: 'Free' };
    expect((await actionsPOST(req('/actions', body), ctx())).status).toBe(403);
    expect((await actionsPOST(req('/actions', body, BROWSER), ctx())).status).toBe(403);
    expect((await actionsPOST(req('/actions', body, { ...BROWSER, [STATUS_GATE_HEADER]: 'voice-gate.9999999999999.forged' }), ctx())).status).toBe(403);
    const m = await json(await gateGET(req('/gate', undefined, BROWSER), ctx()));
    expect(m.success).toBe(true);
    const r = await actionsPOST(req('/actions', body, { ...BROWSER, [STATUS_GATE_HEADER]: String(m.data?.token) }), ctx());
    expect(r.status).toBe(200);
    const a = await json(r);
    expect(a.data).toEqual({ inboxId: expect.any(String), snapshotAt: expect.any(String) });
  });

  it('inbox lists the pending click, ack settles it once, and a second ack is a 409', async () => {
    const h = { ...BROWSER, [STATUS_GATE_HEADER]: mintGateToken().token };
    const a = await json(await actionsPOST(req('/actions', { kind: 'decide-for-me', dimension: 'vision.audience' }, h), ctx()));
    const id = String(a.data?.inboxId);
    expect((await inboxGET(req('/inbox?state=bogus'), ctx())).status).toBe(400);
    const list = await json(await inboxGET(req('/inbox?state=pending'), ctx()));
    const items = list.data?.items as Array<{ id: string; kind: string; state: string }>;
    expect(items.some((i) => i.id === id && i.kind === 'decide-for-me' && i.state === 'pending')).toBe(true);
    expect((await ackPOST(req('/inbox/ack', { id, state: 'applied', note: 'drafted an audience' }), ctx())).status).toBe(200);
    const again = await ackPOST(req('/inbox/ack', { id, state: 'applied' }), ctx());
    expect(again.status).toBe(409);
    expect((await json(again)).error).toMatch(/^already settled by/);
    expect((await ackPOST(req('/inbox/ack', { id: 'nope', state: 'applied' }), ctx())).status).toBe(404);
  });

  it('a click whose stored details are damaged says so, and does not hide the others', async () => {
    const h = { ...BROWSER, [STATUS_GATE_HEADER]: mintGateToken().token };
    const click = async (dimension: string) => String((await json(await actionsPOST(req('/actions', { kind: 'decide-for-me', dimension }, h), ctx()))).data?.inboxId);
    const [broken, whole] = [await click('vision.audience'), await click('ship.price')];
    getStatusDb().prepare('UPDATE gs_inbox SET payload_json = ? WHERE id = ?').run('{"applied": "Asked', broken);
    const list = await json(await inboxGET(req('/inbox?state=pending'), ctx()));
    const items = (list.data?.items ?? []) as Array<{ id: string; payload: Record<string, unknown> }>;
    expect(items.find((i) => i.id === broken)?.payload).toEqual({ unreadable: true });
    expect(items.find((i) => i.id === whole)?.payload).toMatchObject({ applied: expect.any(String) });
    for (const id of [broken, whole]) expect((await ackPOST(req('/inbox/ack', { id, state: 'failed', note: 'test' }), ctx())).status).toBe(200);
  });

  it('the stream answers text/event-stream and delivers status.changed after a write', async () => {
    const r = await streamGET(req('/stream'), ctx());
    expect(r.headers.get('content-type')).toBe('text/event-stream');
    const reader = r.body!.getReader();
    // The first frame says at once that the line is open.
    expect(new TextDecoder().decode((await reader.read()).value)).toBe(': open\n\n');
    await writePOST(req('/write', { op: 'setMeta', phase: 'production' }), ctx());
    const { value } = await reader.read();
    const frame = new TextDecoder().decode(value);
    expect(frame).toMatch(/^id: \d+\ndata: /);
    expect(JSON.parse(frame.split('data: ')[1])).toMatchObject({ type: 'status.changed', gameId: GAME });
    await reader.cancel();
  });
});
