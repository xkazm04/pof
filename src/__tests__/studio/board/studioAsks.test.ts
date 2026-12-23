import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { ThreadRow } from '@/lib/studio/threadStore';

const threads = vi.hoisted(() => new Map<string, ThreadRow>());
const startTurn = vi.hoisted(() => vi.fn());
vi.mock('@/lib/studio/threadStore', () => ({
  getThreadRow: (g: string, s: string) => threads.get(`${g}/${s}`),
  ensureInboxThread: () => { throw new Error('not in this suite'); },
}));
vi.mock('@/lib/studio/threadRunner', () => ({ turnSettled: () => undefined, startTurn }));
vi.mock('@/lib/studio/board/bindings', () => ({ GIT_TIMEOUT_MS: 10_000, realBindings: () => { throw new Error('tests pass bindings'); } }));

import { POST as answerPOST } from '@/app/api/games/[gameId]/decisions/route';
import { getGame } from '@/lib/games/registry';
import { parseAsk, readAsks, readDecisionsBoard } from '@/lib/games/decisions/readDecisions';
import { readLaneJsonFile } from '@/lib/games/laneJson';
import { readBoard } from '@/lib/studio/boardStore';
import type { DoorBindings } from '@/lib/studio/boardDoor';
import { fileStudioAsk } from '@/lib/studio/studioAsks';
import { STUDIO_MAX_CARDS, studioAskLane } from '@/lib/studio/studioTypes';
import { GATE_HEADER, mintGateToken } from '@/lib/voice/gate';
import { makeDecisionsFixture, type Fixture } from '@/__tests__/games/decisions/decisionsFixture';
import { insertThread, PNG, resolvesAll } from '@/__tests__/studio/board/studioFixture';

const gtai = getGame('gtai');
const prevEnv = process.env.POF_GAME_DECISIONS_GTAI;
let fx: Fixture;
let wt: string;
let t: ThreadRow;
let bindings: DoorBindings;

const track = (row: ThreadRow) => { threads.set(`${row.gameId}/${row.slug}`, row); return row; };
const body = (over: Record<string, unknown> = {}) => ({
  question: 'Which boss intro reads better?',
  options: [
    { key: 'cold', label: 'Cold open', tradeoff: 'Fast, less setup.', media: ['shots/cold.png'] },
    { key: 'walk', label: 'Walk-in', tradeoff: 'Slower, sells the threat.' },
  ],
  default: 'walk',
  ...over,
});
const askFiles = () => fs.readdirSync(path.join(fx.root, 'asks')).filter((n) => n.startsWith('studio-')).sort();

beforeEach(() => {
  fx = makeDecisionsFixture();
  process.env.POF_GAME_DECISIONS_GTAI = fx.root;
  wt = path.join(path.dirname(fx.root), 'wt');
  fs.mkdirSync(path.join(wt, 'shots'), { recursive: true });
  fs.writeFileSync(path.join(wt, 'shots', 'cold.png'), PNG);
  t = track(insertThread({ worktree: wt }));
  // The ask binding reads the real decisions board: the card must name an ask of THIS thread's lane.
  bindings = { ...resolvesAll, ask: (id) => (readAsks(fx.root).asks.find((a) => a.id === id)?.lane === studioAskLane(t.slug) ? null : `no ask ${id}`) };
  startTurn.mockReset();
});
afterEach(() => {
  fx.cleanup();
  if (prevEnv === undefined) delete process.env.POF_GAME_DECISIONS_GTAI; else process.env.POF_GAME_DECISIONS_GTAI = prevEnv;
});

describe('fileStudioAsk', () => {
  it('writes the lane shape parseAsk reads, numbers asks, and places an ask card', async () => {
    const r = await fileStudioAsk(gtai, t.slug, body(), { bindings, now: () => new Date('2026-12-13T09:00:00Z') });
    expect(r).toMatchObject({ ok: true, askId: `studio-${t.slug}-1` });
    const raw = readLaneJsonFile(path.join(fx.root, 'asks', `studio-${t.slug}-1.json`));
    expect(Object.keys(raw as object).sort()).toEqual(['asked', 'default', 'id', 'lane', 'options', 'question']);
    const ask = parseAsk(raw, 0);
    expect(ask).toMatchObject({
      id: `studio-${t.slug}-1`, lane: `studio-${t.slug}`, question: 'Which boss intro reads better?', default: 'walk', asked: '2026-12-13T09:00:00.000Z',
      options: [
        { key: 'cold', label: 'Cold open', tradeoff: 'Fast, less setup.', frames: [fs.realpathSync(path.join(wt, 'shots', 'cold.png'))] },
        { key: 'walk', label: 'Walk-in', frames: [] },
      ],
    });
    expect(readDecisionsBoard(fx.root, 'gtai', '/api/games/gtai/decisions').open.some((d) => d.id === `studio-${t.slug}-1` && d.options[0].media[0].url)).toBe(true);
    expect(r.ok && r.card).toMatchObject({ ok: true, op: { kind: 'ask', line: `Asking you a question (studio-${t.slug}-1).` }, card: { view: 'ask', params: { askId: `studio-${t.slug}-1` } } });

    const second = await fileStudioAsk(gtai, t.slug, body({ default: undefined }), { bindings });
    expect(second).toMatchObject({ ok: true, askId: `studio-${t.slug}-2` });
    expect(askFiles()).toEqual([`studio-${t.slug}-1.json`, `studio-${t.slug}-2.json`]);
  });

  it('refuses bad bodies and media outside the worktree, writing nothing', async () => {
    for (const bad of [
      body({ options: [{ key: 'a', label: 'A', tradeoff: '' }] }),
      body({ options: [{ key: 'a', label: 'A' }, { key: 'a', label: 'B' }] }),
      body({ default: 'nope' }),
      body({ question: '  ' }),
      body({ options: [{ key: 'a', label: 'A', media: ['../outside.png'] }, { key: 'b', label: 'B' }] }),
      body({ options: [{ key: 'a', label: 'A', media: [path.join(wt, 'shots', 'cold.png')] }, { key: 'b', label: 'B' }] }),
    ]) {
      expect(await fileStudioAsk(gtai, t.slug, bad, { bindings })).toMatchObject({ ok: false, status: 400 });
    }
    expect(askFiles()).toEqual([]);
  });

  it('a full board refuses BEFORE the question lands on the owner\'s board', async () => {
    const { applyShow } = await import('@/lib/studio/boardStore');
    for (let i = 0; i < STUDIO_MAX_CARDS; i++) {
      if (i % 6 === 0) t = track({ ...t, turn: t.turn + 1 });
      expect(applyShow('gtai', t.slug, { view: 'lanes', params: {} }, 'assistant', { bindings }).ok).toBe(true);
    }
    t = track({ ...t, turn: t.turn + 1 });
    expect(await fileStudioAsk(gtai, t.slug, body(), { bindings })).toMatchObject({ ok: false, status: 409, refusal: 'board-full' });
    expect(askFiles()).toEqual([]);
    expect(readBoard('gtai', t.slug).cards).toHaveLength(STUDIO_MAX_CARDS);
  });
});

describe('decisions POST hook', () => {
  const BROWSER = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' };
  const answer = (b: unknown) => answerPOST(new NextRequest('http://localhost/api/games/gtai/decisions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...BROWSER, [GATE_HEADER]: mintGateToken().token }, body: JSON.stringify(b),
  }), { params: Promise.resolve({ gameId: 'gtai' }) });
  const json = async (r: Response) => (await r.json()) as { success: boolean; data?: { continued?: unknown; answer?: unknown } };

  it('an answer to a Studio ask starts the thread\'s next turn with the answer as its source', async () => {
    const filed = await fileStudioAsk(gtai, t.slug, body(), { bindings });
    const askId = filed.ok ? filed.askId : '';
    startTurn.mockReturnValue({ ok: true, data: { turn: 4 } });
    const res = await json(await answer({ id: askId, choice: 'cold', note: 'faster is better' }));
    expect(res).toMatchObject({ success: true, data: { answer: { id: askId, choice: 'cold' }, continued: { ok: true, turn: 4 } } });
    expect(startTurn).toHaveBeenCalledTimes(1);
    const [game, slug, text, source] = startTurn.mock.calls[0];
    expect([game, slug]).toEqual(['gtai', t.slug]);
    expect(text).toContain('Which boss intro reads better?');
    expect(text).toContain('Cold open');
    expect(text).toContain('faster is better');
    expect(source).toEqual({ kind: 'answer', askId, choice: 'cold', note: 'faster is better' });
  });

  it('a refused or throwing start is reported, never swallowed; a lane ask continues nothing', async () => {
    const filed = await fileStudioAsk(gtai, t.slug, body(), { bindings });
    const askId = filed.ok ? filed.askId : '';
    startTurn.mockReturnValue({ ok: false, error: 'the game already runs two threads' });
    expect((await json(await answer({ id: askId, choice: 'walk' }))).data?.continued).toEqual({ ok: false, reason: 'the game already runs two threads' });
    startTurn.mockImplementation(() => { throw new Error('studio threadRunner.startTurn: not built yet (WP-B1b)'); });
    expect((await json(await answer({ id: askId, choice: 'cold' }))).data?.continued).toEqual({ ok: false, reason: expect.stringContaining('not built yet') });
    startTurn.mockReset();
    const lane = await json(await answer({ id: 'arena-1', choice: 'pistol' }));
    expect(lane.success).toBe(true);
    expect(lane.data && 'continued' in lane.data).toBe(false);
    expect(startTurn).not.toHaveBeenCalled();
  });
});
