/** What a council seat is told, through `submit` (the council runner is mocked at the Studio's one door, no model is called). */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CouncilRunInput } from '@/lib/council/types';

const port = vi.hoisted(() => ({
  startCouncilRun: vi.fn(), readCouncilRun: vi.fn(), revealCouncilRun: vi.fn(), stopCouncilRun: vi.fn(), presetSeats: vi.fn(),
}));
vi.mock('@/lib/decision-studio/councilPort', () => port);

import { exploreRoot } from '@/lib/decision-studio/fileArea';
import { addRound, openExploration, submit } from '@/lib/decision-studio/studio';
import type { StudioSubmit } from '@/lib/decision-studio/types';
import { DEFAULT_DIMENSIONS } from '@pof-std/contracts';
import { setMeta, writeDecision } from '@/lib/game-status/writes';

const games: string[] = [];
const freshGame = () => { const g = `cb-${process.pid}-${games.length + 1}`; games.push(g); return g; };
afterAll(() => { for (const g of games) fs.rmSync(path.dirname(exploreRoot(g)), { recursive: true, force: true }); });

beforeEach(() => {
  for (const f of Object.values(port)) f.mockReset();
  port.presetSeats.mockReturnValue([{ id: 's1', cli: 'claude', model: 'claude-fable-5-2', label: 'Fable' }]);
  port.readCouncilRun.mockReturnValue({ state: 'running' });
  port.startCouncilRun.mockImplementation((input: CouncilRunInput) => ({ id: `run-${games.at(-1)}`, ...input, state: 'queued', outputs: [] }));
});

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
const settle = (g: string, dimension: string, value: string) => must(writeDecision(g, { dimension, action: 'confirm', value, by: 'you' }));
const open = (g: string) => {
  const ex = must(openExploration(g, 'play.loop', 'What does the player do every night?'));
  return must(addRound(g, ex.id, { direction: 'Two loops', by: 'agent', variants: [
    { kind: 'text', summary: 'Smuggle by boat', body: 'Smuggle by boat\nThe tide decides which pier is open.' },
    { kind: 'text', summary: 'Run a tavern', body: 'Run a tavern\nEvery guest wants a secret.' },
  ] }));
};
const told = (g: string, s: Omit<StudioSubmit, 'explorationId' | 'more'>, ex = open(g)) => {
  must(submit(g, { ...s, explorationId: ex.id, more: { direction: 'Shorter nights', preset: 'p', kind: 'text' } }));
  return (port.startCouncilRun.mock.calls[0][0] as CouncilRunInput).brief.prompt;
};

describe('the brief of a council round', () => {
  it('says what game it is and what is settled, without the Studio\'s bookkeeping', () => {
    const g = freshGame();
    must(setMeta(g, { pitch: 'A smuggler harbour at night.', genre: 'Management sim', engine: 'Godot' }));
    settle(g, 'vision.audience', 'Adults with short evenings - owner note: no children (picked in Decision Studio: vision.audience round 2 B)');
    must(writeDecision(g, { dimension: 'vision.pitch', action: 'propose', proposal: 'An undecided draft' }));
    const said = told(g, { verdicts: [] });
    for (const line of ['- Pitch: A smuggler harbour at night.', '- Genre: Management sim', '- Engine: Godot', 'Adults with short evenings (the owner added: no children)', '"Core loop" (play.loop): What does the player do every night?']) {
      expect(said).toContain(line);
    }
    expect(said).not.toMatch(/Decision Studio|undecided draft|Phase|recorded answer today/);
  });

  it('carries the marks and the note sent with this very ask, and the text of what was kept', () => {
    const g = freshGame();
    const ex = open(g);
    const [a, b] = ex.rounds[0].variants;
    const said = told(g, { verdicts: [{ variantId: a.id, verdict: 'keep', note: 'the tide!' }, { variantId: b.id, verdict: 'drop' }], note: 'No combat at all' }, ex);
    expect(said).toContain('- A [keep]: Smuggle by boat - owner\'s note: the tide!');
    expect(said).toContain('- B [drop]: Run a tavern');
    expect(said).toContain('The tide decides which pier is open.');
    expect(said).not.toContain('Every guest wants a secret.');
    expect(said).toContain('The owner\'s note on this decision: No combat at all');
  });

  it('names the answer that is looked at again, once', () => {
    const g = freshGame();
    settle(g, 'play.loop', 'Load, sail, lie');
    const said = told(g, { verdicts: [] });
    expect(said).toContain('The recorded answer today, which the owner is looking at again: Load, sail, lie');
    expect(said.match(/Load, sail, lie/g)).toHaveLength(1);
  });

  it('stays readable for a game with a long record: the same area first, the rest counted', () => {
    const g = freshGame();
    for (const d of DEFAULT_DIMENSIONS.dimensions) if (d.id !== 'play.loop') settle(g, d.id, `${d.id} ${'word '.repeat(700)}`);
    const said = told(g, { verdicts: [] });
    expect(said.length).toBeLessThan(15_000);
    const listed = said.split('What is already settled')[1].split('\n').filter((l) => l.includes(' word'));
    const inArea = DEFAULT_DIMENSIONS.dimensions.filter((d) => d.id.startsWith('play.') && d.id !== 'play.loop').map((d) => d.label);
    expect(listed.slice(0, inArea.length).map((l) => l.slice(2, l.indexOf(': ')))).toEqual(inArea);
    expect(said).toContain(`- and ${DEFAULT_DIMENSIONS.dimensions.length - 1 - listed.length} more that are not listed here`);
  });
});
