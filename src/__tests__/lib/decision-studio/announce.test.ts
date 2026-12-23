/** Every committed Studio write tells the open page once; a read, a refusal and an empty submit tell nobody. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';

const port = vi.hoisted(() => ({
  startCouncilRun: vi.fn(), readCouncilRun: vi.fn(), revealCouncilRun: vi.fn(), stopCouncilRun: vi.fn(), presetSeats: vi.fn(),
}));
vi.mock('@/lib/decision-studio/councilPort', () => port);

import { exploreRoot } from '@/lib/decision-studio/fileArea';
import { addRound, listExplorations, openExploration, settleRequest, submit } from '@/lib/decision-studio/studio';
import { handOff } from '@/lib/decision-studio/floorPlanHandoff';
import { lastStatusSeq } from '@/lib/game-status/events';

const games: string[] = [];
const freshGame = () => { const g = `an-${process.pid}-${games.length}-${Date.now().toString(36)}`; games.push(g); return g; };
afterAll(() => { for (const g of games) fs.rmSync(path.dirname(exploreRoot(g)), { recursive: true, force: true }); });
beforeEach(() => { for (const f of Object.values(port)) f.mockReset(); port.readCouncilRun.mockReturnValue(null); });

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
/** How many times the game was told during `act`. */
const told = (game: string, act: () => void): number => { const before = lastStatusSeq(game); act(); return lastStatusSeq(game) - before; };
const round = { direction: 'Two ways', by: 'agent' as const, variants: [{ kind: 'text' as const, summary: 'One' }] };
const open = (g: string) => must(openExploration(g, 'look.animation', 'Sprites or a rig?'));

it('says an opened question, a round and a settled request once each, and a refusal not at all', () => {
  const g = freshGame();
  let id = '';
  expect(told(g, () => { id = open(g).id; })).toBe(1);
  expect(told(g, () => { openExploration(g, 'look.animation', 'Again?'); })).toBe(0);
  expect(told(g, () => { must(addRound(g, id, round)); })).toBe(1);
  let requestId = '';
  expect(told(g, () => { requestId = must(submit(g, { explorationId: id, verdicts: [], note: 'Warmer' })).requestId!; })).toBe(1);
  expect(told(g, () => { must(settleRequest(g, { id: requestId, state: 'done' })); })).toBe(1);
  expect(told(g, () => { settleRequest(g, { id: requestId, state: 'done' }); })).toBe(0);
});

it('says nothing for a submit that changes nothing, and nothing for a list', () => {
  const g = freshGame(), id = open(g).id;
  expect(told(g, () => { must(submit(g, { explorationId: id, verdicts: [] })); })).toBe(0);
  expect(told(g, () => { listExplorations(g); listExplorations(g); })).toBe(0);
});

it('lands a council run when it ends, says so, and a later list says nothing', () => {
  const g = freshGame(), id = open(g).id;
  let ended: () => void = () => {};
  port.presetSeats.mockReturnValue([{ id: 's1', cli: 'claude', model: 'm', label: 'L' }]);
  port.startCouncilRun.mockImplementation((_input: unknown, onEnd: () => void) => { ended = onEnd; return { id: 'cr-1' }; });
  expect(told(g, () => { must(submit(g, { explorationId: id, verdicts: [], more: { direction: 'Warmer', preset: 'p' } })); })).toBe(1);
  port.readCouncilRun.mockReturnValue({ id: 'cr-1', state: 'failed', seats: [], outputs: [] });
  expect(told(g, () => ended())).toBe(1);
  expect(told(g, () => { listExplorations(g); })).toBe(0);
});

it('says the hand-off after it is all in, and a repeat not at all', () => {
  const g = freshGame();
  expect(told(g, () => { must(handOff(g)); })).toBeGreaterThan(0);
  expect(told(g, () => { must(handOff(g)); })).toBe(0);
});
