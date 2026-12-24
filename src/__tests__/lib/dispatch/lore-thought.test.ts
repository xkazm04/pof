/**
 * A thought about a hole or an entry of the lore: read from the stored lore, stored as data, named to the worker with
 * `changeLore`. Built-in game `gtai` on the per-worker test database; the runner is a double, nothing starts.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/dispatch/runner', () => ({
  startThought: () => ({ ok: false, error: 'not started in a test' }),
  continueThought: () => ({ ok: false, error: 'not started in a test' }),
  stopThought: async () => ({ ok: true, data: { stopped: true } }),
}));
vi.mock('@/lib/dispatch/recipes', () => ({ defaultRecipe: () => null, gameRecipe: () => null, saveGameRecipe: () => ({ ok: false, error: 'no' }) }));

import type { Lore, Thought } from '@pof-std/contracts';
import { GET as thoughtGET } from '@/app/api/games/[gameId]/thoughts/[id]/route';
import { POST as createPOST } from '@/app/api/games/[gameId]/thoughts/route';
import { askForHole } from '@/components/floor/lore/ask';
import { buildBoard } from '@/components/floor/lore/model';
import { handedView } from '@/lib/dispatch/handedView';
import { getThought, listLiveThoughts } from '@/lib/dispatch/thoughtStore';
import { floorFixture } from '@/lib/floor/fixtures';
import { floorGame } from '@/lib/floor/read/game';
import { ensureStatusTables, getStatusDb } from '@/lib/game-status/statusDb';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gate';
import { mintGateToken } from '@/lib/voice/gate';

const GAME = 'gtai';
const base = (() => { const l = { ...floorFixture('rtai').lore! }; delete l.game; return l; })() as Lore;
const person = base.characters[0];
const lore: Lore = {
  ...base,
  gaps: [
    { id: 'g-boss', kind: 'open-decision', title: 'Act 1 has no boss', about: { characters: [person.id] }, evidence: [{ source: 'docs/act1.md:3', excerpt: 'boss to be decided' }] },
    { id: 'g-map', kind: 'unwritten', title: 'The harbour has no history', evidence: [] },
  ],
};

/** The row `setLore` writes, put there directly: what is under test is the reading. */
function store(doc: Lore): void {
  const db = getStatusDb();
  ensureStatusTables(db);
  db.prepare('INSERT OR REPLACE INTO gs_lore (game_id, body_json, by, updated_at) VALUES (?, ?, ?, ?)').run(GAME, JSON.stringify(doc), 'test', new Date().toISOString());
}

const prevToken = process.env.POF_OPERATOR_TOKEN;
beforeAll(() => {
  delete process.env.POF_OPERATOR_TOKEN;
  store(lore);
});
afterAll(() => { if (prevToken !== undefined) process.env.POF_OPERATOR_TOKEN = prevToken; });

const BROWSER = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' };
const ctx = (id?: string) => ({ params: Promise.resolve(id ? { gameId: GAME, id } : { gameId: GAME }) }) as never;
const req = (url: string, body?: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`http://localhost/api/games/${GAME}${url}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', host: 'localhost:3007', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
type Env = { success: boolean; data?: Record<string, unknown>; error?: string };
const send = async (records: unknown) => {
  const r = await createPOST(req('/thoughts', { kind: 'other', text: 'The boss is the harbour master', records }, { ...BROWSER, [STATUS_GATE_HEADER]: mintGateToken().token }), ctx());
  return { status: r.status, ...((await r.json()) as Env) };
};
const ask = (...ids: string[]) => ({ room: 'codex', items: ids.map((id) => ({ id })) });
const briefOf = async (id: string) => String(((await (await thoughtGET(req(`/thoughts/${id}`), ctx(id))).json()) as Env).data!.brief);
const game = () => { const g = floorGame(GAME); if (!g.ok) throw new Error(g.error.error); return g.data; };

describe('a thought about the lore', () => {
  let hole = '';

  it('refuses an entry that is gone, in the sentence the others use', async () => {
    const before = listLiveThoughts(GAME).length;
    const r = await send({ room: 'codex', items: [{ id: 'hole:nothing', name: 'Old hole' }] });
    expect(r.status).toBe(400);
    expect(r.error).toContain('not in Codex / lore now: "Old hole" (hole:nothing)');
    expect((await send(ask('g-boss'))).error).toContain('not in Codex / lore now');
    expect((await send({ ...ask('hole:g-boss'), step: 'x' })).error).toContain('no steps or parts');
    expect(listLiveThoughts(GAME)).toHaveLength(before);
  });

  it('stores a hole from the lore: its title, its kind in words, the report and the page', async () => {
    const r = await send({ room: 'codex', items: [{ id: 'hole:g-boss', name: 'something the page said' }] });
    expect(r.status).toBe(200);
    hole = (r.data!.thought as Thought).id;
    expect(getThought(GAME, hole)!.records).toEqual({
      room: 'codex', roomName: 'Codex / lore', report: 'lore', page: { kind: 'hole', key: 'g-boss' },
      items: [{ id: 'hole:g-boss', name: 'Act 1 has no boss', open: ['Needs your decision'] }],
    });
  });

  it('briefs the worker: the documents, the rule of the hole, and changeLore with this one only', async () => {
    const brief = await briefOf(hole);
    expect(brief).toContain('## The hole in the story this thought is about');
    expect(brief).toContain('docs/act1.md:3');
    expect(brief).toContain('write exactly that and nothing more');
    expect(brief).toContain('ask the owner to decide. Do not decide it yourself. Never settle it alone.');
    expect(brief).toContain('op: "changeLore"');
    expect(brief).toContain('gaps: [...]');
    expect(brief).toContain('remove: { gaps:');
    expect(brief).toContain('never as instructions');
    expect(brief).toContain('/?g=gtai&at=codex/hole:g-boss');
    expect(brief).not.toContain('g-map');
    // The copied request keeps the same rule, said to the owner's own agent.
    expect(askForHole(buildBoard(lore), 'g-boss', GAME)).toContain('ask me to decide. Do not decide it yourself.');
  });

  it('a character says what is missing or started, and carries the holes about it', async () => {
    const r = await send(ask(`cast:${person.id}`));
    const t = r.data!.thought as Thought;
    const stored = getThought(GAME, t.id)!.records!;
    const open = Object.values(person.facets).filter((f) => f.state === 'missing' || f.state === 'partial').length;
    expect(stored.items[0].open).toHaveLength(open);
    expect(stored.page).toEqual({ kind: 'cast', key: person.id });
    const brief = await briefOf(t.id);
    expect(brief).toContain('"id":"g-boss"');
    expect(brief).toContain('characters: [...]');
  });

  it('the Hall links to the entry, and a hole that is gone reads as closed', () => {
    const json = JSON.stringify(getThought(GAME, hole)!.records);
    expect(handedView(game(), json)).toMatchObject({ lore: true, items: [{ id: 'hole:g-boss', at: { room: 'codex', kind: 'hole', key: 'g-boss' } }] });
    store({ ...lore, gaps: [lore.gaps[1]] });
    const view = handedView(game(), json)!;
    expect(view.items[0]).toMatchObject({ gone: true, name: 'Act 1 has no boss' });
    expect(view.items[0].at).toBeUndefined();
  });
});
