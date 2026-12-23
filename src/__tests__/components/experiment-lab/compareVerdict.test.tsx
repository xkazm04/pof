/** The comparison states a run exactly as the result page does: no green beside a failed check. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { ExperimentHistory } from '@/components/experiment-lab/ExperimentHistory';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const json = (data: unknown) => ({ json: async () => ({ success: true, data }) }) as Response;
const row = { id: 'r1', createdAt: 't', mode: 'scenario', ok: true, error: null, durationMs: 1000, hasScreenshot: false, captureState: 'none', label: 'scenario' };
const summary = { sampleCount: 8, maxSpeed: 0, maxAnimSpeed: 0, displacement: 0, montagePlayed: false };

async function compare(over: Record<string, unknown>) {
  const detail = { ...row, spec: { python: '' }, markers: {}, observationSummary: summary, verdict: null, behavioralVerdict: null, screenshotPath: null, ...over };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('/runs/') ? json(detail) : json({ runs: [row] }))));
  render(<ExperimentHistory refreshKey={0} />);
  fireEvent.click(await screen.findByLabelText(/Compare .* as A/));
  fireEvent.click(screen.getByLabelText(/Compare .* as B/));
  return screen.findByLabelText('compare');
}

describe('CompareColumn', () => {
  it('a run that failed its check is not called fine', async () => {
    const view = await compare({ behavioralVerdict: { status: 'fail', detail: 'moved: displacement 0' } });
    expect(view.textContent).not.toContain('✓ ran');
    expect(view.textContent).toContain('8 SAMPLES OBSERVED');
    expect(view.textContent).toContain('moved: displacement 0');
  });

  it('a scenario nobody checked says so, and one without samples is named as such', async () => {
    expect((await compare({})).textContent).toContain('UNVERIFIED');
    cleanup();
    expect((await compare({ ok: false, error: 'no player', observationSummary: null })).textContent).toContain('NO SAMPLES');
  });
});
