/** How a finished council run becomes a round (the council runner is mocked at the Studio's one door, no model is called). */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CouncilOutput, CouncilRun, CouncilRunInput, OutputKind } from '@/lib/council/types';

const port = vi.hoisted(() => ({
  startCouncilRun: vi.fn(), readCouncilRun: vi.fn(), revealCouncilRun: vi.fn(), stopCouncilRun: vi.fn(), presetSeats: vi.fn(),
}));
vi.mock('@/lib/decision-studio/councilPort', () => port);

import { exploreRoot } from '@/lib/decision-studio/fileArea';
import { getStudioDb } from '@/lib/decision-studio/studioDb';
import { listCouncilRuns, listExplorations, openExploration, submit, syncRounds } from '@/lib/decision-studio/studio';

const games: string[] = [];
afterAll(() => { for (const g of games) fs.rmSync(path.dirname(exploreRoot(g)), { recursive: true, force: true }); });

let run: CouncilRun;
beforeEach(() => {
  for (const f of Object.values(port)) f.mockReset();
  port.presetSeats.mockReturnValue([
    { id: 's1', cli: 'claude', model: 'claude-opus-5-5', effort: 'high', label: 'Opus 5.5 high' },
    { id: 's2', cli: 'codex', model: 'gpt-6.1-sol', effort: 'high', label: 'GPT 6.1 Sol high' },
  ]);
  port.startCouncilRun.mockImplementation((input: CouncilRunInput) => {
    run = { id: `land-${process.pid}-${games.length}`, ...input, blind: true, state: 'running', createdAt: '2026-12-28T10:00:00.000Z', outputs: [] };
    return run;
  });
  port.readCouncilRun.mockImplementation(() => run);
});

type Seat = Partial<CouncilOutput> & { state: CouncilOutput['state'] };
/** A council of two seats on a fresh question, ended with these; what each seat wrote is on disk. */
function ended(kind: OutputKind, a: Seat, b: Seat): string {
  const g = `cl-${process.pid}-${games.length + 1}`;
  games.push(g);
  const ex = openExploration(g, 'play.loop', 'Every night?');
  if (!ex.ok) throw new Error(ex.error);
  const s = submit(g, { explorationId: ex.data.id, verdicts: [], more: { direction: 'Two ways', preset: 'p', kind } });
  if (!s.ok) throw new Error(s.error);
  for (const f of [...(a.files ?? []), ...(b.files ?? [])]) {
    fs.mkdirSync(path.dirname(path.join(run.outDir, f)), { recursive: true });
    fs.writeFileSync(path.join(run.outDir, f), 'x');
  }
  run = { ...run, state: 'done', outputs: [
    { id: 'o1', runId: run.id, seatId: 's1', label: 'A', kind, ...a }, { id: 'o2', runId: run.id, seatId: 's2', label: 'B', kind, ...b },
  ] };
  return g;
}
const options = (g: string) => listExplorations(g)[0].rounds[0]?.variants.map((v) => [v.label, v.summary]);

describe('a finished council run as a round', () => {
  it('an option keeps the letter of its seat when the other seat failed, and the failure names no maker', () => {
    const g = ended('text', { state: 'failed', error: 'claude exited 1: Opus is overloaded for claude-opus-5-5, try Fable 5.2' }, { state: 'done', text: 'One boat, one lie' });
    expect(options(g)).toEqual([['B', 'One boat, one lie']]);
    const [told] = listCouncilRuns(g);
    expect(told.state).toBe('landed');
    expect(told.note).toContain('A: ');
    expect(told.note).toContain('is overloaded');
    expect(told.note).not.toMatch(/claude|opus|fable|5\.[25]/i);
  });

  it('a page without an entry does not take the other seat\'s page with it', () => {
    const g = ended('spike', { state: 'done', text: 'Tiles', files: ['s1/assets/a.png'] }, { state: 'done', text: 'Boats', files: ['s2/index.html'] });
    expect(options(g)).toEqual([['B', 'Boats']]);
    expect(listCouncilRuns(g)[0].note).toContain('A: no page to open');
  });

  it.each([
    ['# **Bribe the tide warden**\n\nWhy.', 'Bribe the tide warden'],
    ['---\n\n- Pick `night_market`, not *day_market*', 'Pick night_market, not day_market'],
    ['1. See [the map](https://example.test/x) first', 'See the map first'],
    ['1920. A port city in snake_case', '1920. A port city in snake_case'],
    ['2 * 3 * 4 boats', '2 * 3 * 4 boats'],
  ])('its line is plain: %j', (text, summary) => {
    const g = ended('text', { state: 'done', text }, { state: 'done', text: 'x' });
    expect(options(g)?.[0]).toEqual(['A', summary]);
  });

  it('a first line too long for a summary says that it goes on', () => {
    const g = ended('text', { state: 'done', text: 'word '.repeat(300) }, { state: 'done', text: 'x' });
    const line = options(g)?.[0][1] ?? '';
    expect(line.length).toBeLessThanOrEqual(600);
    expect(line.endsWith('word…')).toBe(true);
  });

  it('a run another Poof server landed in the same moment stays landed, with one round', () => {
    const g = ended('text', { state: 'done', text: 'a' }, { state: 'done', text: 'b' });
    port.readCouncilRun.mockImplementationOnce(() => {
      syncRounds(g); // the other server
      return run;
    });
    syncRounds(g);
    expect(listExplorations(g)[0].rounds).toHaveLength(1);
    expect(getStudioDb().prepare('SELECT state, note FROM studio_council_runs WHERE run_id = ?').get(run.id)).toEqual({ state: 'landed', note: null });
  });
});
