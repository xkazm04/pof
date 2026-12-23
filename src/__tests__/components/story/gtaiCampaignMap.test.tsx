/**
 * /story for GTAI renders its campaign from `GET /api/games/<game>/story` instead of
 * the stored graphs. With no quest packages the skeleton shows every act, "no contracts yet", and
 * the open-canon beats (`OPEN_CANON_BEATS`: the betrayal) as locked. A placed quest shows on its beat. The Orrery
 * is stubbed (canvas); the graph it is handed is asserted instead. Plain DOM, own cleanup.
 */
import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { OrreryDataset } from '@/components/story/orrery/OrreryView';
import { campaignMapOf } from '@/lib/games/story/campaignMap';
import { OPEN_CANON_BEATS } from '@/lib/games/gtai-quest/storyGuard';
import { LEDGER_QUEST } from '@/__tests__/games/gtai-quest/fixtures';
import { chooseGame } from '@/components/floor/shell/currentGame';

const seen = vi.hoisted(() => ({ datasets: [] as OrreryDataset[] }));
vi.mock('@/components/story/orrery/OrreryView', () => ({
  OrreryView: ({ datasets }: { datasets: OrreryDataset[] }) => {
    seen.datasets = datasets;
    return <div data-testid="orrery-stub">{datasets.map((d) => d.label).join('|')}</div>;
  },
}));

import { StoryMap } from '@/components/story/StoryMap';

function stubFetch(data: unknown) {
  const fn = vi.fn((url: string) => Promise.resolve({ json: () => Promise.resolve(url === '/api/games/gtai/story' ? { success: true, data } : { success: true, data: [] }) }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

beforeEach(() => {
  seen.datasets = [];
  window.history.replaceState(null, '', '/story?g=gtai');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  chooseGame('pof');
  window.history.replaceState(null, '', '/');
});

describe('/story for GTAI', () => {
  it('with no packages renders the skeleton, "no contracts yet" and the locked protected beats', async () => {
    const fn = stubFetch({ ...campaignMapOf([]), hash: 'h'.repeat(64), source: 'games/gtai/quests' });
    render(<StoryMap campaign="gtai" />);
    await screen.findByTestId('gtai-campaign-summary');
    expect(fn).toHaveBeenCalledWith('/api/games/gtai/story', undefined);
    expect(fn.mock.calls.some(([u]) => String(u).startsWith('/api/story/graphs'))).toBe(false);
    expect(screen.getByTestId('gtai-campaign-count').textContent).toContain('no contracts yet');
    expect(screen.getByTestId('gtai-campaign-empty').textContent).toContain('campaign skeleton');
    for (const act of ['prologue', 'clock-out', 'act1', 'act2', 'act3', 'act4', 'finale']) {
      expect(screen.getByTestId(`campaign-act-${act}`)).toBeTruthy();
    }
    expect(OPEN_CANON_BEATS.length).toBeGreaterThan(0);
    for (const id of OPEN_CANON_BEATS) {
      const b = screen.getByTestId(`campaign-beat-${id}`);
      expect(b.getAttribute('data-state')).toBe('locked');
      expect(b.querySelector('[data-status="bad"]')?.textContent?.toLowerCase()).toContain('locked');
    }
    for (const id of ['act1.soul-1', 'act4.soul-4']) {
      expect(screen.getByTestId(`campaign-beat-${id}`).getAttribute('data-state')).toBe('open');
    }
    expect(seen.datasets[0].graph.graphId).toBe('gtai-campaign');
    expect(seen.datasets[0].project).toBeUndefined(); // not a stored graph: no walk target
  });

  it('on a phone the acts and the map take turns, and a wide window has no such button', async () => {
    stubFetch({ ...campaignMapOf([]), hash: 'h'.repeat(64), source: 'games/gtai/quests' });
    render(<StoryMap campaign="gtai" />);
    const summary = await screen.findByTestId('gtai-campaign-summary');
    const pane = () => summary.closest('[data-pane]')?.getAttribute('data-pane');
    expect(pane()).toBe('map');
    fireEvent.click(screen.getByRole('button', { name: 'Show the acts' }));
    expect(pane()).toBe('acts');
    expect(screen.getByTestId('orrery-stub')).toBeTruthy(); // hidden, not taken down: its zoom and place stay
    fireEvent.click(screen.getByRole('button', { name: 'Show the map' }));
    expect(pane()).toBe('map');
    const wide = fs.readFileSync('src/components/story/StoryPage.module.css', 'utf8').split('@media')[0].replace(/\/\*[\s\S]*?\*\//g, '').trim();
    expect(wide).toBe('.actsButton { display: none; }');
  });

  it('shows a ledger quest in its act', async () => {
    stubFetch({ ...campaignMapOf([LEDGER_QUEST]), hash: 'h'.repeat(64), source: 'games/gtai/quests' });
    render(<StoryMap campaign="gtai" />);
    const q = await screen.findByTestId('campaign-quest-witnesses-are-crumbs');
    expect(q.textContent).toContain('Witnesses Are Crumbs');
    expect(q.textContent).toContain('in act');
    expect(screen.getByTestId('gtai-campaign-count').textContent).toContain('1 contract');
    expect(screen.queryByTestId('gtai-campaign-empty')).toBeNull();
  });

  it('names the checks that failed, in words, and says each beat note once', async () => {
    const map = campaignMapOf([LEDGER_QUEST]);
    stubFetch({ ...map, findings: { errors: 1, warnings: 2, codes: ['UNREACHABLE', 'VAR_NEVER_READ'] }, hash: 'h'.repeat(64), source: 'games/gtai/quests' });
    render(<StoryMap campaign="gtai" />);
    const summary = await screen.findByTestId('gtai-campaign-summary');
    expect(summary.textContent).toContain('1 error · 2 warnings');
    expect(screen.getByTestId('gtai-campaign-findings').textContent).toBe('Story checks to look at: unreachable, var never read.');
    expect(screen.getByTestId('campaign-beat-act1.soul-1').hasAttribute('title')).toBe(false);
  });

  it('a failed read shows the error with Retry', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ json: () => Promise.resolve({ success: false, error: 'disk gone' }) })));
    render(<StoryMap campaign="gtai" />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Could not load the GTAI campaign: disk gone');
  });
});
