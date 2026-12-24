/** A Studio question stays true: no options yet, a moved pick, an answer changed since, a settled decision. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const dir = makeTempDir('pof-lotv-b-');
process.env.POF_DB_PATH = path.join(dir, 'pof.db');

const { openExploration, addRound, submit, listExplorations } = await import('@/lib/decision-studio/studio');
const { pickStands } = await import('@/lib/decision-studio/decisionNow');
const { settledNotice } = await import('@/lib/decision-studio/settledNotice');
const { getStudioDb } = await import('@/lib/decision-studio/studioDb');
const { setMeta, recordOwnerAction } = await import('@/lib/game-status/writes');
const { POST: submitRoute } = await import('@/app/api/games/[gameId]/studio/submit/route');
const { POST: openRoute } = await import('@/app/api/games/[gameId]/studio/explorations/route');

const GAME = 'gtai';
const DIM = 'look.animation';
const ok = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const rows = (table: string) => getStudioDb().prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[];

beforeAll(() => { fs.mkdirSync(path.join(dir, 'x'), { recursive: true }); });
afterAll(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* the database stays open on Windows */ } });

describe('a question and its pick', () => {
  it('is refused at the agent door for a game without a status, saying what to do', async () => {
    const res = await openRoute(new Request(`http://localhost/api/games/${GAME}/studio/explorations`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dimension: DIM, question: 'How does it move?' }),
    }) as never, { params: Promise.resolve({ gameId: GAME }) } as never);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/no status yet.*poof_status_write/);
    expect(listExplorations(GAME)).toEqual([]);
  });

  it('moves the pick by the owner alone, once, naming the new option; an answer changed elsewhere is noticed', async () => {
    ok(setMeta(GAME, { pitch: 'A game' }));
    const ex = ok(openExploration(GAME, DIM, 'How does it move?', { by: 'claude' }));
    expect(settledNotice(GAME, DIM)).toEqual({});
    const round = ok(addRound(GAME, ex.id, { direction: 'two ways', by: 'agent', variants: [{ kind: 'text', summary: 'Sprites' }, { kind: 'text', summary: 'Rig' }] })).rounds[0];
    const [a, b] = round.variants;
    ok(submit(GAME, { verdicts: [], explorationId: ex.id, pickVariantId: a.id }));
    const row = () => rows('studio_explorations').find((x) => x.id === ex.id) as { dimension: string; picked_variant_id: string; pick_inbox_id: string; opened_by: string };
    expect(row().opened_by).toBe('claude');
    expect(pickStands(getStudioDb(), GAME, row())).toBe(true);
    expect(submit(GAME, { verdicts: [], explorationId: ex.id, pickVariantId: a.id })).toMatchObject({ ok: false, status: 409 });
    expect(submit(GAME, { verdicts: [], explorationId: ex.id, more: { direction: 'again' } })).toMatchObject({ ok: false, status: 409 });

    // Without the page's token the route refuses: an agent can not move the pick.
    const res = await submitRoute(new Request(`http://localhost/api/games/${GAME}/studio/submit`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ explorationId: ex.id, pickVariantId: b.id }),
    }) as never, { params: Promise.resolve({ gameId: GAME }) } as never);
    expect(res.status).toBe(403);
    expect(row().picked_variant_id).toBe(a.id);

    const first = row().pick_inbox_id;
    const moved = ok(submit(GAME, { verdicts: [], explorationId: ex.id, pickVariantId: b.id }));
    expect(moved.exploration).toMatchObject({ state: 'picked', pickedVariantId: b.id });
    expect(moved.inboxId).not.toBe(first);
    const pending = rows('gs_inbox').filter((x) => x.state === 'pending');
    expect(pending.map((x) => x.id)).toEqual([moved.inboxId]);
    expect(String(pending[0].payload_json)).toContain('round 1 B');
    expect(settledNotice(GAME, DIM).settled).toMatch(/already settled.*Rig/);

    ok(recordOwnerAction(GAME, { kind: 'answer', dimension: DIM, value: 'Hand-drawn frames' }));
    expect(pickStands(getStudioDb(), GAME, row())).toBe(false);
    ok(submit(GAME, { verdicts: [], explorationId: ex.id, pickVariantId: b.id }));
    expect(pickStands(getStudioDb(), GAME, row())).toBe(true);
    expect(listExplorations(GAME)[0].state).toBe('picked');
  });
});
