/**
 * The shared "Lanes control room" over a stubbed fetch (it reads only the API): loading, a failed read with Retry,
 * an unconfigured game, an unreadable root beside a good one, a card per lane (state tag, model, cost, commit,
 * journal line), the selected lane's detail (REPORT.md, frame thumbnails from the served URL, the build-evidence
 * choice), and a stale board kept when a later poll fails. Plain DOM assertions; own cleanup.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock', variable: 'font-var' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

import { Lanes, scheduleText } from '@/components/layout-lab/game/operations/lanes';
import { LANE_LEVEL, commitLine, sessionLine } from '@/components/layout-lab/game/operations/laneCard';
import { LaneDetail, laneFacts } from '@/components/layout-lab/game/operations/laneDetail';
import { isLanesBoard } from '@/components/layout-lab/game/operations/lanesData';
import { ProjectFacts } from '@/components/layout-lab/game/operations/ProjectFacts';
import { GAMES } from '@/lib/games/registry';
import { UI_TIMEOUTS } from '@/lib/constants';
import { LIGHT } from '@/components/layout-lab/theme';
import type { LanesBoard, LaneView, RunnerRootView } from '@/lib/games/runners/runnerTypes';

const READ_AT = '2026-11-03T12:00:00.000Z';
const lane = (over: Partial<LaneView> = {}): LaneView => ({
  id: 'pof-control-room', rootName: 'gtai-day-pof', model: 'claude-sonnet-5-5', effort: 'high', cwd: 'C:/wt/control-room', cwdExists: true, branch: 'gtai-control-room',
  state: 'running', phase: 'BUILD', iterations: 3, failedSessions: 0, costUsd: 4.5, apiCostUsd: 1, frames: [], hasEvidence: true,
  lastCommit: { sha: 'abcdef0123', subject: 'feat: lanes board', at: '2026-11-03T11:40:00.000Z' }, lastJournalLine: '- 11:55 MILESTONE board reads', ...over,
});
const root = (over: Partial<RunnerRootView> = {}): RunnerRootView => ({
  root: 'C:/kiro/gtai-day-pof', name: 'gtai-day-pof', ok: true, phase: 'BUILD',
  schedule: { freeze: '2026-11-03T16:00:00.000Z', report: '2026-11-03T16:30:00.000Z', until: '2026-11-03T17:00:00.000Z', source: 'launch.cmd' },
  billing: { line: 'API key blocked until 12:20, subscription free' }, lanes: [lane()], ...over,
});
const board = (roots: RunnerRootView[], over: Partial<LanesBoard> = {}): LanesBoard => ({ gameId: 'gtai', readAt: READ_AT, configured: true, roots, ...over });

function stubFetch(...responses: Array<{ success: boolean; data?: unknown; error?: string } | 'pending'>) {
  const fn = vi.fn();
  for (const r of responses) fn.mockImplementationOnce(() => (r === 'pending' ? new Promise(() => {}) : Promise.resolve({ json: () => Promise.resolve(r) })));
  fn.mockImplementation(() => new Promise(() => {}));
  vi.stubGlobal('fetch', fn);
  return fn;
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const panel = (pick = vi.fn(), evidenceLane: string | null = null) => render(<Lanes t={LIGHT} gameId="gtai" evidenceLane={evidenceLane} onPickEvidence={pick} />);

describe('Lanes', () => {
  it('shows loading against the lanes URL', () => {
    const fn = stubFetch('pending');
    panel();
    expect(screen.getByTestId('game-home-lanes').textContent).toContain('Reading the lane runners');
    expect(fn).toHaveBeenCalledWith('/api/games/gtai/lanes', undefined);
  });

  it('a failed read shows the error with a Retry that re-reads', async () => {
    const fn = stubFetch({ success: false, error: 'boom' }, { success: true, data: board([root()]) });
    panel();
    expect((await screen.findByRole('alert')).textContent).toContain('lanes unavailable (boom)');
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await screen.findByTestId('lane-card-pof-control-room');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('a first session still running is not "no sessions"', async () => {
    stubFetch({ success: true, data: board([root({ lanes: [lane({ iterations: 0, liveSession: 1, costUsd: 0, apiCostUsd: 0 })] })]) });
    panel();
    expect((await screen.findByTestId('lane-card-pof-control-room')).textContent).toContain('session 1 running · cost is recorded when it ends');
  });

  it('an unconfigured game says so', async () => {
    stubFetch({ success: true, data: board([], { configured: false, reason: 'pof declares no lane runner roots' }) });
    panel();
    expect((await screen.findByTestId('lanes-unconfigured')).textContent).toContain('declares no lane runner roots');
  });

  it('renders a card per lane with state, model, cost, commit and journal line; an unreadable root says why', async () => {
    stubFetch({ success: true, data: board([
      root({ lanes: [lane(), lane({ id: 'idle', state: 'blocked', iterations: 0, lastCommit: undefined, lastJournalLine: undefined, cwdExists: false })] }),
      root({ name: 'gtai-night', root: 'C:/kiro/gtai-night', ok: false, error: 'runner root not on disk: C:/kiro/gtai-night', lanes: [], schedule: undefined, phase: undefined, billing: undefined }),
    ]) });
    panel();
    const card = await screen.findByTestId('lane-card-pof-control-room');
    expect(card.getAttribute('data-state')).toBe('running');
    expect(card.textContent).toContain('running');
    expect(card.textContent).toContain('claude-sonnet-5-5');
    expect(card.textContent).toContain('3 sessions done · $4.50 ($1.00 API key)');
    expect(screen.getByTestId('lane-commit-pof-control-room').textContent).toBe('abcdef0 feat: lanes board · 20 min ago');
    expect(screen.getByTestId('lane-journal-pof-control-room').textContent).toBe('- 11:55 MILESTONE board reads');
    expect(card.textContent).not.toContain('failed');
    const idle = screen.getByTestId('lane-card-idle');
    expect(idle.textContent).toContain('no sessions yet');
    expect(idle.textContent).not.toContain('0 sessions done');
    expect(idle.textContent).toContain('worktree missing');
    expect(idle.textContent).toContain('no JOURNAL.md line yet');
    expect(screen.getByTestId('runner-billing-gtai-day-pof').textContent).toContain('API key blocked until 12:20');
    expect(screen.getByTestId('runner-root-error-gtai-night').textContent).toContain('runner root not on disk');
  });

  it('selecting a lane shows its report, frames served by URL, and lets the evidence be picked', async () => {
    const pick = vi.fn();
    stubFetch({ success: true, data: board([root({ lanes: [lane({
      report: { bytes: 2048, mtime: '2026-11-03T11:00:00.000Z', excerpt: '# Report\nIt works.', truncated: false },
      frames: [{ file: 'a.png', title: 'Control room', source: 'pof-ui', note: '1440 px', url: '/api/games/gtai/lanes/frame?lane=pof-control-room&file=a.png' }],
    })] })]) });
    panel(pick);
    fireEvent.click(await screen.findByTestId('lane-card-pof-control-room'));
    const detail = screen.getByTestId('lane-detail-pof-control-room');
    expect(detail.textContent).toContain('2.0 KB, written 1 h ago');
    expect(screen.getByTestId('lane-report-pof-control-room').textContent).toContain('It works.');
    const img = detail.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/api/games/gtai/lanes/frame?lane=pof-control-room&file=a.png');
    expect(img.getAttribute('alt')).toBe('Control room');
    fireEvent.click(screen.getByTestId('lane-evidence-pof-control-room'));
    expect(pick).toHaveBeenCalledWith('pof-control-room');
  });

  it('a lane with no report, frames or evidence folder says what is missing', async () => {
    stubFetch({ success: true, data: board([root({ lanes: [lane({ hasEvidence: false })] })]) });
    panel();
    fireEvent.click(await screen.findByTestId('lane-card-pof-control-room'));
    const detail = screen.getByTestId('lane-detail-pof-control-room');
    expect(detail.textContent).toContain('not written yet');
    expect(detail.textContent).toContain('No build/evidence/ folder in this worktree yet.');
    expect(screen.getByTestId('lane-no-frames-pof-control-room').textContent).toContain('No frames.json');
    expect(screen.queryByTestId('lane-report-pof-control-room')).toBeNull();
  });
});

describe('polling', () => {
  it('re-reads on the poll interval and keeps the last board, marked stale, when a poll fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const fn = vi.fn();
      fn.mockImplementationOnce(() => Promise.resolve({ json: () => Promise.resolve({ success: true, data: board([root()]) }) }));
      fn.mockImplementation(() => Promise.resolve({ json: () => Promise.resolve({ success: false, error: 'disk gone' }) }));
      vi.stubGlobal('fetch', fn);
      panel();
      await screen.findByTestId('lane-card-pof-control-room');
      await vi.advanceTimersByTimeAsync(UI_TIMEOUTS.lanesPoll + 50);
      expect((await screen.findByRole('alert')).textContent).toContain('last re-read failed (disk gone)');
      expect(screen.getByTestId('lane-card-pof-control-room')).toBeTruthy();
      expect(fn.mock.calls.length).toBeGreaterThanOrEqual(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Project facts', () => {
  function reads(...intakes: unknown[]) {
    const fn = vi.fn(async (url: string) => {
      const data = url.endsWith('/intake') ? intakes.shift()
        : url.endsWith('/lanes') ? board([root()])
          : { binding: 'unbound', reason: 'No checkout', rows: [], aggregate: {}, readAt: READ_AT };
      return { json: async () => ({ success: true, data }) };
    });
    vi.stubGlobal('fetch', fn);
    return fn;
  }

  it('distinguishes malformed intake from zero, then retries just that read', async () => {
    const requests = reads({ pending: -1 }, { pending: 2, proposals: [] });
    render(<ProjectFacts game={GAMES.gtai} t={LIGHT} />);
    expect((await screen.findByRole('alert')).textContent).toContain('intake unavailable');
    expect(screen.getByTestId('game-home-engine').textContent).toContain('godot');
    expect(screen.getByTestId('game-home-canon').textContent).toContain('(cached)');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('2 pending review');
    expect(requests.mock.calls.filter(([url]) => url.endsWith('/intake'))).toHaveLength(2);
    expect(requests).toHaveBeenCalledTimes(4);
  });

  it('scopes the lane filter and intake to their game across a switch', async () => {
    const requests = reads({ proposals: [{ status: 'pending' }, { status: 'accepted' }] }, { pending: 0 });
    const { rerender } = render(<ProjectFacts game={GAMES.gtai} t={LIGHT} />);
    await screen.findByText('1 pending review');
    fireEvent.click(await screen.findByTestId('lane-card-pof-control-room'));
    fireEvent.click(screen.getByTestId('lane-evidence-pof-control-room'));
    expect(requests.mock.calls.flat()).toContain('/api/games/gtai/build-health?lane=pof-control-room');
    rerender(<ProjectFacts game={GAMES.pof} t={LIGHT} />);
    await screen.findByText('No proposals pending');
    expect(requests.mock.calls.flat()).toContain('/api/games/pof/build-health');
    expect(requests.mock.calls.flat()).not.toContain('/api/games/pof/build-health?lane=pof-control-room');
    expect(screen.queryByTestId('build-health-clear-lane')).toBeNull();
  });
});

describe('helpers', () => {
  it('every lane state has a tag level; blocked is the only bad one', () => {
    expect(Object.entries(LANE_LEVEL).filter(([, l]) => l === 'bad').map(([s]) => s)).toEqual(['blocked']);
  });
  it('sessionLine names failed sessions, so a 3-second crash is not a plain "session done"', () => {
    expect(sessionLine(lane({ iterations: 1, failedSessions: 1, costUsd: 0, apiCostUsd: 0 }))).toBe('1 session done (1 failed) · $0.00 ($0.00 API key)');
    expect(sessionLine(lane({ failedSessions: 0 }))).toBe('3 sessions done · $4.50 ($1.00 API key)');
  });
  it('the last session says it ended in an error, so "exit 0" does not read as success', () => {
    const last = { n: 3, phase: 'BUILD', billing: 'subscription', code: 0, timedOut: false, limited: false, drained: false, wallS: 60, start: '' };
    expect(laneFacts(lane({ lastIteration: { ...last, isError: true } }), READ_AT).last).toBe('#3 BUILD · exit 0 · subscription · ended in an error');
    expect(laneFacts(lane({ lastIteration: last }), READ_AT).last).toBe('#3 BUILD · exit 0 · subscription');
  });
  it('a lane whose state can not be read has unknown sessions and cost, not zero', () => {
    const l = lane({ iterations: 0, costUsd: 0, apiCostUsd: 0, state: 'pending', stateUnreadable: 'state.json can not be read' });
    expect(sessionLine(l)).toBe('sessions and cost unknown');
    expect(laneFacts(l, READ_AT)).toMatchObject({ sessions: 'unknown', cost: 'unknown' });
  });
  it('sessions with no recorded cost are said, on the card and in the detail', () => {
    const l = lane({ unpricedSessions: 3, costUsd: 0, apiCostUsd: 0 });
    expect(sessionLine(l)).toBe('3 sessions done · cost not recorded');
    expect(laneFacts(l, READ_AT).cost).toBe('cost not recorded');
  });
  it('the detail gives the reason a frames.json shows nothing, instead of "no frames.json yet"', () => {
    render(<LaneDetail lane={lane({ framesProblem: 'frames.json can not be read (x)' })} readAt={READ_AT} t={LIGHT} evidenceLane={null} onPickEvidence={() => undefined} />);
    expect(screen.getByTestId('lane-no-frames-pof-control-room').textContent).toBe('frames.json can not be read (x)');
  });
  it('commitLine and scheduleText never invent a value', () => {
    expect(commitLine(lane({ lastCommit: undefined }), READ_AT)).toBe('no commit read');
    expect(commitLine(lane({ lastCommit: undefined, cwdExists: false }), READ_AT)).toBe('worktree missing');
    expect(commitLine(lane({ commitsThisRun: 0 }), READ_AT)).toContain('no commit of its own yet (tip is the base)');
    expect(commitLine(lane({ commitsThisRun: 1 }), READ_AT)).toContain('1 commit this run');
    expect(commitLine(lane({ commitsThisRun: 4 }), READ_AT)).toContain('4 commits this run');
    expect(commitLine(lane(), READ_AT)).not.toContain('this run');
    expect(scheduleText(root({ schedule: undefined, phase: undefined }))).toBe('schedule unknown');
    expect(scheduleText(root({ schedule: { ...root().schedule!, source: 'default' } }))).toContain('runner defaults');
  });
  it('isLanesBoard refuses a shape missing what the panel reads', () => {
    expect(isLanesBoard(board([]))).toBe(true);
    expect(isLanesBoard({ roots: [] })).toBe(false);
    expect(isLanesBoard(null)).toBe(false);
  });
});
