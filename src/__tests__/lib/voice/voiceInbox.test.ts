/**
 * The owner asks for voices, and an agent hears what the owner did with them: one unread item per character and kind
 * (per quest for take verdicts), for the registered game bound to the voice store's folder when there is one. Through
 * the real routes; no provider and no session.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const started = Date.now(); // process ids are reused: a pid alone can open an older run's files
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-vitest/voice-inbox-${process.pid}-${started}`;
  process.env.POF_DB_PATH = `${dir}/pof.db`;
  process.env.POF_VOICE_DIR = `${dir}/voice`;
  delete process.env.POF_OPERATOR_TOKEN;
  return dir;
});

import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { POST as requestPOST } from '@/app/api/games/[gameId]/voice/casting/request/route';
import { POST as submitPOST } from '@/app/api/games/[gameId]/voice/casting/submit/route';
import { POST as verdictPOST } from '@/app/api/games/[gameId]/voice/takes/verdict/route';
import { POST as castPOST } from '@/app/api/games/[gameId]/voice/voices/cast/route';
import { GET as inboxGET } from '@/app/api/games/[gameId]/status/inbox/route';
import { buildDocket, queueOf } from '@/components/floor/hall/docket';
import { floorFixture } from '@/lib/floor/fixtures';
import { floorGame } from '@/lib/floor/read/game';
import { buildOperations } from '@/lib/floor/read/hall/operations';
import { buildVoice } from '@/lib/floor/read/hall/voice';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { castingCharacters, castingView } from '@/lib/voice/castingView';
import { insertCandidate, insertRound } from '@/lib/voice/castingDb';
import { getVoiceDb, questRoot } from '@/lib/voice/conn';
import { listTakes } from '@/lib/voice/voice-db';
import { addStockCandidate } from '@/lib/voice/design';
import { GATE_HEADER, mintGateToken } from '@/lib/voice/gate';
import { syncQueue } from '@/lib/voice/lineQueue';
import { generateTakes, type TakeDeps } from '@/lib/voice/takes';
import { inboxGameFor } from '@/lib/voice/voiceInbox';
import { makeFixtureRoot } from './voiceFixture';

const ctx = (gameId = 'gtai') => ({ params: Promise.resolve({ gameId }) });
const prevRoot = process.env.POF_GAMES_ROOT;
const gameDir = path.join(TMP, 'game');

function post(route: (req: NextRequest, c: ReturnType<typeof ctx>) => Promise<Response>, body: unknown, owner = true) {
  const headers: Record<string, string> = owner ? { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', [GATE_HEADER]: mintGateToken().token } : {};
  return route(new NextRequest('http://localhost/api/x', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }), ctx());
}
interface Item { kind: string; payload: Record<string, unknown> }
async function inbox(gameId: string): Promise<Item[]> {
  const r = await inboxGET(new NextRequest(`http://localhost/api/games/${gameId}/status/inbox?state=pending`), ctx(gameId));
  return ((await r.json()) as { data: { items: Item[] } }).data.items.filter((i) => i.kind === 'voice');
}
const events = async (gameId: string) => (await inbox(gameId)).map((i) => i.payload.event);
const hallVoice = () => {
  const g = floorGame('neon-run');
  if (!g.ok) throw new Error(g.error.error);
  return { voice: buildVoice(g.data).voice, operations: buildOperations(g.data).operations };
};
const docket = () => buildDocket({ ...floorFixture('rtai').hall, gameId: 'neon-run', decisions: [], explorations: [], ...hallVoice() }, null);

function round(roundNo: number, voices: string[], status = 'open') {
  const db = getVoiceDb();
  insertRound(db, { id: `rd-${roundNo}`, gameId: 'gtai', characterId: 'dock-guard', roundNo, brief: 'b', sampleText: 's', model: 'm', status: status as 'open', ownerNote: null, createdAt: Date.now(), closedAt: null });
  for (const id of voices) {
    db.prepare("INSERT OR IGNORE INTO voice_voices (id,gameId,characterId,name,providerVoiceId,source,designPrompt,previews,status,createdAt,updatedAt) VALUES (?,'gtai','dock-guard',?,NULL,'designed','g','[]','candidate',0,0)").run(id, `Guard ${id}`);
    insertCandidate(db, { voiceId: id, roundId: `rd-${roundNo}`, label: id, seed: 1, parentVoiceId: null, verdict: 'pending', note: null, verdictAt: null });
  }
}

beforeAll(() => {
  process.env.POF_GAMES_ROOT = makeFixtureRoot();
  fs.mkdirSync(gameDir, { recursive: true });
  fs.writeFileSync(path.join(gameDir, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: 'neon-run', title: 'Neon Run', framework: 'arcade-runner', engine: { kind: 'web' } }));
  process.env.POF_GAME_ROOT_GTAI = gameDir;
  expect(registerGame(gameDir).ok).toBe(true);
});
beforeEach(() => {
  const db = getVoiceDb();
  syncQueue(db, 'gtai', questRoot());
  for (const t of ['voice_cast_requests', 'voice_cast_rounds', 'voice_cast_candidates', 'voice_voices', 'voice_takes', 'voice_verdicts']) db.exec(`DELETE FROM ${t}`);
  getStatusDb().prepare('DELETE FROM gs_inbox').run();
});
afterAll(() => {
  if (prevRoot === undefined) delete process.env.POF_GAMES_ROOT; else process.env.POF_GAMES_ROOT = prevRoot;
  delete process.env.POF_GAME_ROOT_GTAI;
});

describe('which game hears it', () => {
  const entry = (id: string, root: string, ok = true) => ({ ok, id, root }) as never;
  it('the registered game bound to the store\'s folder, else the store; the newest of two', () => {
    const rootOf = () => '/games/rtai';
    expect(inboxGameFor('gtai', { rootOf, games: () => [] })).toBe('gtai');
    expect(inboxGameFor('gtai', { rootOf, games: () => [entry('other', '/games/other')] })).toBe('gtai');
    expect(inboxGameFor('gtai', { rootOf, games: () => [entry('a', '/games/rtai'), entry('b', '/games/rtai'), entry('c', '/games/rtai', false)] })).toBe('b');
    expect(inboxGameFor('gtai', { rootOf: () => null, games: () => [entry('a', '/games/rtai')] })).toBe('gtai');
  });
});

describe('asking for voices', () => {
  it('is the owner\'s: an agent gets 403 and nothing is stored', async () => {
    expect((await post(requestPOST, { characterId: 'dock-guard' }, false)).status).toBe(403);
    expect(castingView(getVoiceDb(), questRoot(), 'gtai', 'dock-guard').request).toBeNull();
    expect(await inbox('neon-run')).toEqual([]);
  });

  it('two presses make one request and one item; a new direction replaces both; it can be taken back', async () => {
    expect((await post(requestPOST, { characterId: 'nobody' })).status).toBe(404);
    expect((await post(requestPOST, { characterId: 'dock-guard', direction: 'gravel' })).status).toBe(200);
    const first = castingView(getVoiceDb(), questRoot(), 'gtai', 'dock-guard').request;
    await post(requestPOST, { characterId: 'dock-guard', direction: 'gravel' });
    expect(castingView(getVoiceDb(), questRoot(), 'gtai', 'dock-guard').request).toEqual(first);
    await post(requestPOST, { characterId: 'dock-guard', direction: 'younger' });
    expect((await inbox('neon-run')).map((i) => i.payload)).toEqual([expect.objectContaining({ event: 'asked', store: 'gtai', character: 'dock-guard', note: 'younger' })]);
    expect(await inbox('gtai')).toEqual([]);

    // With the agent: findable under Casting, not in "For you", and the click shows as waiting for an agent.
    const d = docket();
    const e = d.byId.get('neon-run:voice:dock-guard')!;
    expect(e).toMatchObject({ waiting: false, state: 'Voices asked for', bucket: 'With the agent', voiceStore: 'gtai', voiceAsk: { direction: 'younger' } });
    expect(queueOf(d, new Set()).map((x) => x.id)).not.toContain(e.id);
    expect(d.agentOps).toEqual([expect.objectContaining({ waiting: false, op: expect.objectContaining({ kind: 'inbox', needs: 'none', lane: 'agent', title: 'You asked for voices for Dock Guard' }) })]);
    expect(castingCharacters(getVoiceDb(), questRoot(), 'gtai').find((c) => c.id === 'dock-guard')?.asked).toBe(true);

    await post(requestPOST, { characterId: 'dock-guard', takeBack: true });
    expect(castingView(getVoiceDb(), questRoot(), 'gtai', 'dock-guard').request).toBeNull();
    expect(await events('neon-run')).toEqual(['taken-back']);
    expect(docket().byId.get('neon-run:voice:dock-guard')).toMatchObject({ waiting: true });
    await post(requestPOST, { characterId: 'dock-guard', takeBack: true });
    expect(await events('neon-run')).toEqual(['taken-back']);
  });

  it('a newer round answers it; an open round takes no request', async () => {
    await post(requestPOST, { characterId: 'dock-guard' });
    round(1, ['v1']);
    expect(castingView(getVoiceDb(), questRoot(), 'gtai', 'dock-guard').request).toBeNull();
    expect(docket().byId.get('neon-run:voice:dock-guard')).toMatchObject({ waiting: true, state: 'Your verdicts' });
    expect((await post(requestPOST, { characterId: 'dock-guard' })).status).toBe(409);
  });
});

describe('what the agent hears', () => {
  it('a submitted round replaces the answered request, and the next round is the agent\'s move', async () => {
    await post(requestPOST, { characterId: 'dock-guard' });
    round(1, ['v1', 'v2']);
    const r = await post(submitPOST, { roundId: 'rd-1', verdicts: [{ voiceId: 'v1', verdict: 'iterate' }, { voiceId: 'v2', verdict: 'decline' }], note: 'more panic' });
    expect(r.status).toBe(200);
    expect((await inbox('neon-run')).map((i) => i.payload)).toEqual([expect.objectContaining({ event: 'round-submitted', round: 1, iterate: 1, declined: 1, note: 'more panic' })]);
    expect(docket().byId.get('neon-run:voice:dock-guard')).toMatchObject({ waiting: false, state: 'With the agent', bucket: 'With the agent' });
  });

  it('a voice cast outside a round is told once; the same cast again is not', async () => {
    const v = addStockCandidate(getVoiceDb(), 'gtai', 'dock-guard', 'stock-1', 'Chris', null);
    expect((await post(castPOST, { voiceId: v.id })).status).toBe(200);
    await post(castPOST, { voiceId: v.id });
    expect((await inbox('neon-run')).map((i) => i.payload)).toEqual([expect.objectContaining({ event: 'cast', character: 'dock-guard', cast: { voiceId: v.id, name: v.name } })]);
  });

  it('take verdicts make one item per quest that keeps the first unread time; no change queues nothing', async () => {
    const db = getVoiceDb();
    addStockCandidate(db, 'gtai', 'dock-guard', 'stock-1', 'Chris', null);
    const deps: TakeDeps = { synth: async () => ({ bytes: Buffer.from('mp3'), format: 'mp3', sentText: 'x', chars: 1 }), createVoice: async () => 'made', measure: async () => ({ durationMs: 1, loudnessLufs: -18, maxSilenceMs: 0 }), now: () => Date.now() };
    const made = await generateTakes(db, { gameId: 'gtai', questId: 'zulu', lineId: 'z1', n: 2, direction: '' }, deps);
    if (!made.ok) throw new Error(made.error);
    const [a, b] = listTakes(db, 'gtai');

    await post(verdictPOST, { takeId: a.id, verdict: 'rejected', note: 'flat' });
    const [first] = await inbox('neon-run');
    expect(first.payload).toMatchObject({ event: 'takes-judged', quest: 'zulu', approved: 0, rejected: 1 });
    await post(verdictPOST, { takeId: b.id, verdict: 'rejected' });
    const two = await inbox('neon-run');
    expect(two).toHaveLength(1);
    expect(two[0].payload).toMatchObject({ rejected: 2, since: first.payload.since });

    getStatusDb().prepare('DELETE FROM gs_inbox').run();
    await post(verdictPOST, { takeId: a.id, verdict: 'rejected', note: 'flat' });
    expect(await inbox('neon-run')).toEqual([]);
  });
});
