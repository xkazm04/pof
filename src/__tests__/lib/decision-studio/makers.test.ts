/** Who made each option: said after the pick or once set aside; before that a blind round carries no maker anywhere. */
import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const dir = makeTempDir('pof-lotv-c-');
process.env.POF_DB_PATH = path.join(dir, 'pof.db');

const { openExploration, addRound, submit, listExplorations, listAnswers } = await import('@/lib/decision-studio/studio');
const { listStudioWaiting } = await import('@/lib/decision-studio/ownerWaiting');
const { makerWords } = await import('@/lib/decision-studio/makers');
const { setMeta } = await import('@/lib/game-status/writes');
const { floorGame } = await import('@/lib/floor/read/game');
const { buildHall } = await import('@/lib/floor/read/hall');
const { dimensionFamily } = await import('@/lib/floor/read/l2/dimension');

afterAll(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* the database stays open on Windows */ } });

const GAME = 'gtai';
const DIM = 'look.animation';
const SECRET = /claude-secret-9|Zebra agent|maxeffort/;
const ok = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const game = () => {
  const g = floorGame(GAME, { root: null });
  if (!g.ok) throw new Error(g.error.error);
  return g.data;
};
const hall = () => JSON.stringify(buildHall(game(), { demo: false, lanes: (id) => ({ gameId: id, readAt: '', configured: false, reason: 'none', roots: [] }) }));
const page = () => JSON.stringify(dimensionFamily.page({ game: game() } as Parameters<typeof dimensionFamily.page>[0], 'dimension', DIM));
const agent = () => JSON.stringify([listExplorations(GAME), ok(listAnswers(GAME)), listStudioWaiting(GAME)]);

describe('who made each option', () => {
  it('words', () => {
    expect(makerWords(JSON.stringify({ seat: 'Claude', model: 'm-1', effort: 'high' }), 'agent')).toBe('Made by Claude (m-1), high effort');
    expect(makerWords(null, 'agent')).toBe('Maker not recorded');
    expect(makerWords(null, 'owner')).toBe('Your own answer');
  });

  it('is in no answer while a blind round is open, and in all of them after', () => {
    ok(setMeta(GAME, { pitch: 'A game' }));
    const ex = ok(openExploration(GAME, DIM, 'How does it move?'));
    const round = ok(addRound(GAME, ex.id, {
      direction: 'two', by: 'agent', blind: true,
      variants: [{ kind: 'text', summary: 'Sprites', source: { seat: 'Zebra agent', model: 'claude-secret-9', effort: 'maxeffort' } }, { kind: 'text', summary: 'Rig' }],
    })).rounds[0];
    ok(submit(GAME, { explorationId: ex.id, verdicts: [{ variantId: round.variants[0].id, verdict: 'keep', note: 'nice' }] }));
    for (const bytes of [hall(), page(), agent()]) expect(bytes).not.toMatch(SECRET);
    expect(page()).toContain('"makersHidden":true');

    ok(submit(GAME, { explorationId: ex.id, verdicts: [], park: true }));
    expect(hall()).toContain('Made by Zebra agent (claude-secret-9), maxeffort effort');
    expect(hall()).toContain('Maker not recorded');
    ok(submit(GAME, { explorationId: ex.id, verdicts: [], park: false }));
    expect(hall()).not.toMatch(SECRET);

    ok(submit(GAME, { explorationId: ex.id, verdicts: [], pickVariantId: round.variants[1].id }));
    for (const bytes of [hall(), page(), agent()]) expect(bytes).toMatch(SECRET);
  });
});
