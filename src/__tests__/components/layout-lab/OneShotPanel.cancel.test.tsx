/** The operator's own stop is not an error: the panel returns to where the run started and shows no error box. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

import { OneShotPanel } from '@/components/layout-lab/one-shot/OneShotPanel';
import { useOneShotJobStore } from '@/stores/oneShotJobStore';
import { useOneShotLabStore } from '@/stores/oneShotLabStore';
import { LIGHT } from '@/components/layout-lab/theme';

const analyzeAsked = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.some(([u]) => String(u).endsWith('/api/one-shot/analyze'));

describe('OneShotPanel: stopping an analysis', () => {
  beforeEach(() => {
    useOneShotJobStore.getState().reset();
    useOneShotLabStore.setState({ panelOpen: true, pendingNavigation: null });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('shows no error after a cancel, and still shows a real failure', async () => {
    let fail = false;
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (!String(url).endsWith('/api/one-shot/analyze')) return Promise.resolve({ ok: false, status: 503, json: async () => ({ success: false, error: 'not in this test' }) });
      if (fail) return Promise.resolve({ ok: false, status: 500, json: async () => ({ success: false, error: 'the catalog could not be read' }) });
      return new Promise((_, reject) => { init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))); });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<OneShotPanel t={LIGHT} />);

    fireEvent.click(screen.getByRole('button', { name: /^analyze/i }));
    await waitFor(() => expect(analyzeAsked(fetchMock)).toBe(true));
    fireEvent.click(await screen.findByRole('button', { name: /cancel/i }));
    await act(async () => { await Promise.resolve(); });
    expect(useOneShotJobStore.getState().phase).toBe('idle');
    expect(screen.queryByText(/^cancelled$/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();

    fail = true;
    fireEvent.click(screen.getByRole('button', { name: /^analyze/i }));
    expect((await screen.findByRole('alert')).textContent).toContain('the catalog could not be read');
  });
});
