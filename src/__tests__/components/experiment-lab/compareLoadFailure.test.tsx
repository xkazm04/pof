/** Picking a run whose detail cannot be loaded says so and offers another try. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import { ExperimentHistory } from '@/components/experiment-lab/ExperimentHistory';

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const json = (body: unknown) => ({ json: async () => body }) as Response;
const row = { id: 'r1', createdAt: 't', mode: 'python', ok: true, error: null, durationMs: 1000, hasScreenshot: false, captureState: 'none', label: 'probe' };

describe('ExperimentHistory compare', () => {
  it('names the run and the reason, and clears when the pick is undone', async () => {
    const f = vi.fn(async (url: string) =>
      String(url).includes('/runs/') ? json({ success: false, error: 'run r1 is unreadable' }) : json({ success: true, data: { runs: [row] } }));
    vi.stubGlobal('fetch', f);
    render(<ExperimentHistory refreshKey={0} />);
    const pickA = await screen.findByLabelText(/Compare .* as A/);
    fireEvent.click(pickA);
    await waitFor(() => expect(screen.queryByText(/Run A could not be loaded: run r1 is unreadable/)).toBeTruthy());
    const detailReads = () => f.mock.calls.filter(([u]) => String(u).includes('/runs/')).length;
    const before = detailReads();
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(detailReads()).toBe(before + 1));
    fireEvent.click(pickA);
    await waitFor(() => expect(screen.queryByText(/could not be loaded/)).toBeNull());
  });
});
