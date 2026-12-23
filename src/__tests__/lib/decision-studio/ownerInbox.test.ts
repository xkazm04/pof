/** Everything the owner does in the Hall reaches the one inbox read, can be settled once, and reading settles nothing. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-vitest/owner-inbox-${process.pid}-${Date.now()}/pof.db`;
});
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { GET as studioGET } from '@/app/api/games/[gameId]/studio/route';
import { exploreRoot } from '@/lib/decision-studio/fileArea';
import { GET as inboxGET } from '@/app/api/games/[gameId]/status/inbox/route';
import { POST as ackPOST } from '@/app/api/games/[gameId]/status/inbox/ack/route';
import { GET as statusGET } from '@/app/api/games/[gameId]/status/route';
import { handOff } from '@/lib/decision-studio/floorPlanHandoff';
import { addRound, listRequests, openExploration, settleRequest, submit } from '@/lib/decision-studio/studio';
import type { StudioWaiting } from '@/lib/decision-studio/ownerWaiting';
import type { StudioSubmit } from '@/lib/decision-studio/types';
import { closeGameId, unknownGame } from '@/lib/game-status/gameRefusal';
import { setMeta } from '@/lib/game-status/writes';

const GAME = 'gtai';
const DIMS = ['look.animation', 'vision.pitch', 'story.cast', 'vision.audience'];
type Env = { success: boolean; data?: Record<string, any>; error?: string }; // eslint-disable-line @typescript-eslint/no-explicit-any
const json = async (r: Response) => (await r.json()) as Env;
const ctx = (gameId = GAME) => ({ params: Promise.resolve({ gameId }) });
const req = (url: string, body?: unknown) => new NextRequest(`http://localhost${url}`, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) });
const read = async (gameId = GAME) => {
  const r = await json(await inboxGET(req('/inbox?state=pending'), ctx(gameId)));
  return r.data as { items: { id: string; kind: string }[]; studio: StudioWaiting[]; hasStatus: boolean };
};
const ack = (id: string, state = 'applied') => ackPOST(req('/ack', { id, state, note: 'done' }), ctx());

/** An open question with one round of two options. */
function question(dimension: string) {
  const ex = openExploration(GAME, dimension, `What about ${dimension}?`);
  if (!ex.ok) throw new Error(ex.error);
  const r = addRound(GAME, ex.data.id, { direction: 'two', by: 'agent', variants: [{ kind: 'text', summary: 'one' }, { kind: 'text', summary: 'two' }] });
  if (!r.ok) throw new Error(r.error);
  return { id: ex.data.id, a: r.data.rounds[0].variants[0].id, b: r.data.rounds[0].variants[1].id };
}
function send(s: Partial<StudioSubmit> & { explorationId: string }) {
  const r = submit(GAME, { verdicts: [], ...s });
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

const prevToken = process.env.POF_OPERATOR_TOKEN;
beforeAll(() => {
  delete process.env.POF_OPERATOR_TOKEN;
  const m = setMeta(GAME, { pitch: 'A test.' });
  if (!m.ok) throw new Error(m.error);
});
afterAll(() => { if (prevToken !== undefined) process.env.POF_OPERATOR_TOKEN = prevToken; });

describe('the one inbox', () => {
  it('holds a new round, a note and the hand-off with the owner words; reading settles nothing', async () => {
    const one = question(DIMS[0]);
    const two = question(DIMS[1]);
    send({ explorationId: one.id, more: { direction: 'darker', kind: 'image' } });
    send({ explorationId: two.id, note: 'B but slower', verdicts: [{ variantId: two.b, verdict: 'keep', note: 'this' }] });
    expect(handOff(GAME).ok).toBe(true);

    const first = await read();
    expect(first.studio.map((i) => i.kind)).toEqual(['new-round', 'note', 'handoff']);
    expect(first.studio[0]).toMatchObject({ words: ['darker'], asked: 'image', dimension: DIMS[0], state: 'exploring' });
    expect(first.studio[1]).toMatchObject({ words: ['B but slower'], marks: [{ round: 1, label: 'B', verdict: 'keep', note: 'this' }] });
    expect(first.studio[2].direction).toContain('Fill the Floor Plan for');
    expect((await read()).studio).toEqual(first.studio);

    // Either door settles a request, once.
    expect((await ack(first.studio[0].id)).status).toBe(200);
    const again = await ack(first.studio[0].id);
    expect(again.status).toBe(409);
    expect((await json(again)).error).toBe(`request ${first.studio[0].id} is already done`);
    expect(settleRequest(GAME, { id: first.studio[0].id, state: 'done' }).ok).toBe(false);
    expect(settleRequest(GAME, { id: first.studio[1].id, state: 'failed', note: 'no' }).ok).toBe(true);
    expect((await ack(first.studio[1].id)).status).toBe(409);
    expect((await ack(first.studio[2].id)).status).toBe(200);
    expect((await read()).studio).toEqual([]);
    expect(listRequests(GAME, 'done')).toHaveLength(2);
  });

  it('collapses set aside, take up and marks on one question into its latest state, and never loses an unread change', async () => {
    const q = question(DIMS[2]);
    send({ explorationId: q.id, verdicts: [{ variantId: q.a, verdict: 'drop' }] });
    const marked = (await read()).studio;
    expect(marked).toMatchObject([{ kind: 'feedback', marks: [{ label: 'A', verdict: 'drop' }] }]);
    send({ explorationId: q.id, park: true, note: 'not now' });
    const aside = (await read()).studio;
    expect(aside).toMatchObject([{ kind: 'set-aside', words: ['not now'], marks: [{ label: 'A' }] }]);
    expect(listRequests(GAME)).toEqual([]);
    // The agent read the first state; its id no longer settles the newer one.
    const stale = await ack(marked[0].id);
    expect(stale.status).toBe(409);
    expect((await json(stale)).error).toMatch(/newer change/);
    send({ explorationId: q.id, park: false });
    const [taken] = (await read()).studio;
    expect(taken).toMatchObject({ kind: 'taken-up', earlier: [{ note: 'not now', when: 'set-aside' }], marks: [{ label: 'A' }] });
    expect(taken.words).toBeUndefined();
    send({ explorationId: q.id, verdicts: [{ variantId: q.a, verdict: 'drop' }] });
    const [last] = (await read()).studio;
    expect(last.kind).toBe('taken-up');
    expect((await ack(last.id)).status).toBe(200);
    expect((await json(await ack(last.id))).error).toBe(`item ${last.id} is already settled: done`);
    // Saving what is already there is not news.
    send({ explorationId: q.id, verdicts: [{ variantId: q.a, verdict: 'drop' }] });
    expect((await read()).studio).toEqual([]);
  });

  it('a pick replaces the unread notice, and a note on a picked question still arrives', async () => {
    const q = question(DIMS[3]);
    send({ explorationId: q.id, verdicts: [{ variantId: q.a, verdict: 'keep' }] });
    send({ explorationId: q.id, pickVariantId: q.a });
    const after = await read();
    expect(after.studio).toEqual([]);
    expect(after.items.filter((i) => i.kind === 'answer')).toHaveLength(1);
    send({ explorationId: q.id, note: 'and keep the hat' });
    expect((await read()).studio).toMatchObject([{ kind: 'feedback', state: 'picked', words: ['and keep the hat'] }]);
  });

  it('a pick names the option, the notes and each file, and says which one is gone', async () => {
    const ex = openExploration(GAME, 'look.ui', 'Which style?');
    if (!ex.ok) throw new Error(ex.error);
    const dir = path.join(exploreRoot(GAME), '_in', 'style');
    fs.mkdirSync(dir, { recursive: true });
    for (const f of ['a.png', 'b.png']) fs.writeFileSync(path.join(dir, f), f);
    const round = addRound(GAME, ex.data.id, { direction: 'two', by: 'agent', variants: [{ kind: 'image', summary: 'Riso', body: 'Flat inks', copyFrom: [dir] }, { kind: 'text', summary: 'Oil' }] });
    if (!round.ok) throw new Error(round.error);
    const [a, b] = round.data.rounds[0].variants;
    send({ explorationId: ex.data.id, pickVariantId: a.id, note: 'warmer', verdicts: [{ variantId: b.id, verdict: 'drop', note: 'heavy' }] });
    const roundAt = path.join(exploreRoot(GAME), ex.data.id, round.data.rounds[0].id);
    fs.rmSync(path.join(roundAt, 'A', 'b.png'));

    const item = (await read()).items.find((i) => (i as { payload?: { pick?: unknown } }).payload?.pick && (i as { dimension?: string }).dimension === 'look.ui') as unknown as { payload: { pick: Record<string, unknown> } };
    expect(item.payload.pick).toMatchObject({
      explorationId: ex.data.id, dimension: 'look.ui', round: 1, label: 'A', body: 'Flat inks', ownerNote: 'warmer',
      others: [{ round: 1, label: 'B', verdict: 'drop', note: 'heavy' }],
      files: [{ path: path.join(roundAt, 'A', 'a.png'), folder: 'Poof' }, { path: path.join(roundAt, 'A', 'b.png'), folder: 'Poof', gone: true }],
    });

    const full = await json(await studioGET(req(`/studio?explorationId=${ex.data.id}`), ctx()));
    const found = (full.data!.explorations as { id: string; rounds: { variants: { fileList?: unknown[] }[] }[] }[]).find((e) => e.id === ex.data!.id)!;
    expect(found.rounds[0].variants[0].fileList).toHaveLength(2);
    const overview = await json(await studioGET(req('/studio'), ctx()));
    expect(JSON.stringify(overview.data)).not.toContain('fileList');
  });

  it('refuses an unknown id and names the one it may have meant', async () => {
    const r = await inboxGET(req('/inbox?state=pending'), ctx('gtia'));
    expect(r.status).toBe(404);
    expect((await json(r)).error).toBe('"gtia" is not a registered game. Did you mean "gtai"? Register a game folder with poof_game_register { root }.');
    expect((await json(await statusGET(req('/status'), ctx('nothing-like-it')))).error).not.toMatch(/Did you mean/);
    expect((await json(await statusGET(req('/status'), ctx('pof')))).error).toMatch(/pof has no project status yet: it is registered/);
    expect((await read('pof'))).toMatchObject({ items: [], studio: [], hasStatus: false });
    expect(unknownGame('gtai')).toBeNull();
    expect(closeGameId('my-gmae', ['my-game', 'other'])).toBe('my-game');
    expect(closeGameId('ab', ['cd'])).toBeUndefined();
  });
});

describe('opening a question', () => {
  it('takes a renamed id as its new one, and says which id was meant', () => {
    const r = openExploration(GAME, 'knowhow.playtest', 'How is it tried?');
    expect(r.ok && r.data.dimension).toBe('play.playtest');
    const bad = openExploration(GAME, 'look.animaton', 'x');
    expect(bad.ok ? '' : bad.error).toContain('Did you mean "look.animation"?');
    const gone = openExploration(GAME, 'knowhow.framework', 'x');
    expect(gone.ok ? '' : gone.error).toContain('left the status');
  });
});
