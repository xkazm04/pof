/**
 * useDynamicTitle through React: an outcome holds until the tab is seen, the favicon repaints only on a tone
 * change, and the always-mounted ActivityChip drives the title from its activity summary.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, act, waitFor } from '@testing-library/react';

vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});
const fetchDrainLease = vi.fn();
vi.mock('@/components/layout-lab/labArtifactClient', () => ({
  fetchDrainLease: (...a: unknown[]) => fetchDrainLease(...a),
}));

import { useDynamicTitle } from '@/hooks/useDynamicTitle';
import { UI_TIMEOUTS } from '@/lib/constants';
import { summarizeActivity, type ActivitySummary } from '@/components/layout-lab/activityModel';
import type { OneShotPhase } from '@/stores/oneShotJobStore';
import { ActivityChip } from '@/components/layout-lab/ActivityChip';
import { LIGHT } from '@/components/layout-lab/theme';
import { useLabRunnerStore } from '@/components/layout-lab/labRunnerStore';
import { useOneShotJobStore } from '@/stores/oneShotJobStore';

function Lab({ summary }: { summary: ActivitySummary }) { useDynamicTitle(summary); return null; }

let visibility: DocumentVisibilityState = 'visible';

function setVisibility(v: DocumentVisibilityState) {
  visibility = v;
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  document.title = 'Original';
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const lab = (phase: OneShotPhase, currentStepIndex = 0): ActivitySummary => summarizeActivity({
  drain: { localDrain: null, lease: { held: false, scope: null, since: null, scopes: [] }, leaseProbe: 'ok' },
  oneShot: { phase, catalogId: 'spellbook', currentStepIndex, totalSteps: 4, refinementTurns: 0 },
});

describe('useDynamicTitle', () => {
  it('latch: an outcome that lands while hidden holds until the tab is seen, then lingers UI_TIMEOUTS.tabOutcomeLinger', () => {
    vi.useFakeTimers();
    const { rerender } = render(<Lab summary={lab('running')} />);
    visibility = 'hidden';
    rerender(<Lab summary={lab('failed')} />);
    act(() => { vi.advanceTimersByTime(UI_TIMEOUTS.tabOutcomeLinger * 10); });
    expect(document.title).toBe('(Failed) Original');

    act(() => setVisibility('visible'));
    expect(document.title).toBe('(Failed) Original');
    act(() => { vi.advanceTimersByTime(UI_TIMEOUTS.tabOutcomeLinger + 1); });
    expect(document.title).toBe('Original');
  });

  it('the favicon canvas is generated once per tone change, not once per summary', () => {
    const { rerender } = render(<Lab summary={lab('idle')} />);
    const create = vi.spyOn(document, 'createElement');
    for (let i = 0; i < 50; i++) rerender(<Lab summary={lab('running', i % 4)} />);
    expect(create.mock.calls.filter(([tag]) => tag === 'canvas').length).toBe(1);
  });

  it('idle -> idle leaves the document title untouched', () => {
    const { rerender } = render(<Lab summary={lab('idle')} />);
    rerender(<Lab summary={lab('idle')} />);
    expect(document.title).toBe('Original');
  });

  it('running-here -> failed reads "(Failed)" over the original title', () => {
    const { rerender } = render(<Lab summary={lab('running')} />);
    expect(document.title).toBe('(Running) Original');
    rerender(<Lab summary={lab('failed')} />);
    expect(document.title).toBe('(Failed) Original');
  });

  it('the always-mounted ActivityChip drives the lab tab', async () => {
    fetchDrainLease.mockResolvedValue({ held: false, scope: null, since: null, scopes: [] });
    useLabRunnerStore.setState({ localDrain: null });
    useOneShotJobStore.getState().reset();
    useOneShotJobStore.setState({ phase: 'running', catalogId: 'spellbook', currentStepIndex: 0, totalSteps: 4 });

    render(<ActivityChip t={LIGHT} />);
    await waitFor(() => expect(document.title).toBe('(Running) Original'));
    act(() => useOneShotJobStore.setState({ phase: 'awaitingRun' }));
    expect(document.title).toBe('(Needs you) Original');
  });
});

describe('useDynamicTitle - favicon restore', () => {
  it('no icon link at first paint: the link the hook created is removed when it finishes', () => {
    document.head.querySelectorAll('link[rel="icon"]').forEach((l) => l.remove());
    const ctx = { fillStyle: '', shadowColor: '', shadowBlur: 0, beginPath() {}, arc() {}, fill() {} };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA');
    const { unmount } = render(<Lab summary={lab('running')} />);
    expect(document.head.querySelectorAll('link[rel="icon"]').length).toBe(1);
    unmount();
    expect(document.head.querySelectorAll('link[rel="icon"]').length).toBe(0);
  });
});
