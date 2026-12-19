/**
 * The completion sheet in /decide (spark decide-to-floor-plan, WP1): the top bar's Finish control names how many
 * decisions are open, the sheet lists per-area counts and the open decisions, Escape closes it, "Move to the Floor
 * Plan" sends ONE gated handoff and opens the Floor Plan, a game past onboarding only gets "Open the Floor Plan", and
 * the sheet opens by itself when no decision is left waiting on the owner.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { DEFAULT_DIMENSIONS, type StatusSnapshot } from '@pof-std/contracts';
import type { Exploration } from '@/lib/decision-studio/types';
import { DecideApp } from '@/components/decide/DecideApp';

vi.mock('@/components/layout-lab/fonts', () => ({ labFontVars: '' }));
vi.mock('next/navigation', async () => {
  const React = await import('react');
  return {
    useSearchParams: () => {
      const [, force] = React.useReducer((x: number) => x + 1, 0);
      React.useEffect(() => {
        const f = () => force();
        window.addEventListener('test-nav', f);
        return () => window.removeEventListener('test-nav', f);
      }, []);
      return new URLSearchParams(window.location.search);
    },
  };
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** Every default decision confirmed except the `open` ones. */
const snapOf = (open: string[], meta: Record<string, unknown> = { phase: 'concept' }) => ({
  meta,
  areas: DEFAULT_DIMENSIONS.areas.map((a) => ({ id: a.id, label: a.label })),
  dimensions: Object.fromEntries(DEFAULT_DIMENSIONS.dimensions.map((d) => [d.id, {
    area: d.area, label: d.label, question: d.question, who: d.who, state: open.includes(d.id) ? 'proposed' : 'confirmed',
  }])),
}) as unknown as StatusSnapshot;

const exploration: Exploration = {
  id: 'x1', gameId: 'castra-clausa', dimension: 'look.art', question: 'Which art style?', state: 'exploring',
  createdAt: '2026-12-19T00:00:00Z', updatedAt: '2026-12-19T00:00:00Z',
  rounds: [{
    id: 'r1', explorationId: 'x1', n: 1, direction: 'Two looks', by: 'agent', blind: false, createdAt: '2026-12-19T00:00:00Z',
    variants: [
      { id: 'vA', roundId: 'r1', label: 'A', kind: 'text', summary: 'Painted', verdict: 'none' },
      { id: 'vB', roundId: 'r1', label: 'B', kind: 'text', summary: 'Flat', verdict: 'none' },
    ],
  }],
};

const body = (data: unknown) => new Response(JSON.stringify({ success: true, data }));

function serve(snap: StatusSnapshot) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/games') return body({ games: [{ id: 'castra-clausa', title: 'Castra Clausa', builtIn: false }] });
    if (url.endsWith('/status/gate')) return body({ token: 'tok-1', expiresAt: Date.now() + 60_000 });
    if (url.endsWith('/studio/handoff') && init?.method === 'POST') {
      return body({ floorPlanUrl: '/layout?v=cockpit&g=castra-clausa', phase: 'production', workId: 'w-1', requestId: 'rq-1' });
    }
    if (url.endsWith('/status')) return body(snap);
    if (url.endsWith('/studio')) return body({ format: 'pof.studio/1', gameId: 'castra-clausa', requests: [], councilRuns: [], explorations: [exploration] });
    if (url === '/api/council/presets') return body({ presets: [] });
    return new Response('{}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  const push = window.history.pushState.bind(window.history);
  vi.spyOn(window.history, 'pushState').mockImplementation((...a) => { push(...a); window.dispatchEvent(new Event('test-nav')); });
});

const finish = (c: HTMLElement) => c.querySelector('[data-testid="dc-finish"]') as HTMLButtonElement;
const sheet = (c: HTMLElement) => c.querySelector('[data-testid="dc-complete"]');

describe('CompletionSheet', () => {
  it('Finish (n open) opens per-area counts and the open list; Escape closes it; an open item opens in /decide', async () => {
    serve(snapOf(['look.art', 'ship.price']));
    window.history.replaceState(null, '', '/decide?g=castra-clausa&d=look.art');
    const { findByText, container } = await act(async () => render(<DecideApp />));
    await findByText('Which art style?');
    expect(finish(container).textContent).toBe('Finish (2 open)');
    await act(async () => { fireEvent.click(finish(container)); });
    const s = sheet(container) as HTMLElement;
    expect(s).not.toBeNull();
    const rows = [...s.querySelectorAll('[data-area]')];
    expect(rows).toHaveLength(DEFAULT_DIMENSIONS.areas.length);
    const look = s.querySelector('[data-area="look"]') as HTMLElement;
    expect(look.hasAttribute('data-complete')).toBe(false);
    expect(s.querySelector('[data-area="vision"]')?.hasAttribute('data-complete')).toBe(true);
    expect(s.querySelector('[data-area="vision"] [aria-label="complete"]')).not.toBeNull();
    expect([...s.querySelectorAll('[data-dimension]')].map((x) => x.getAttribute('data-dimension'))).toEqual(['look.art', 'ship.price']);
    expect(s.querySelector('[data-dimension="ship.price"] a')?.getAttribute('href')).toBe('/decide?g=castra-clausa&d=ship.price');
    expect(s.querySelector('[data-testid="dc-complete-go"]')?.textContent).toBe('Move to the Floor Plan');

    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });
    // The shared Modal fades out (AnimatePresence) before it leaves the DOM.
    await waitFor(() => expect(sheet(container)).toBeNull());

    await act(async () => { fireEvent.click(finish(container)); });
    await act(async () => { fireEvent.click(sheet(container)!.querySelector('[data-dimension="ship.price"] a') as HTMLElement); });
    expect(window.location.search).toContain('d=ship.price');
    await waitFor(() => expect(sheet(container)).toBeNull());
  });

  it('every decision settled: "Finish onboarding"; Move sends one gated handoff and opens the Floor Plan', async () => {
    const fetchMock = serve(snapOf([]));
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign, search: '?g=castra-clausa&d=look.art', href: 'http://localhost/decide?g=castra-clausa&d=look.art' });
    const { findByText, container } = await act(async () => render(<DecideApp />));
    await findByText('Which art style?');
    expect(finish(container).textContent).toBe('Finish onboarding');
    await act(async () => { fireEvent.click(finish(container)); });
    expect(sheet(container)?.querySelector('[data-dimension]')).toBeNull();
    await act(async () => { fireEvent.click(sheet(container)!.querySelector('[data-testid="dc-complete-go"]') as HTMLElement); });
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0][0]).toBe('/api/games/castra-clausa/studio/handoff');
    expect((posts[0][1]?.headers as Record<string, string>)['x-poof-gate']).toBe('tok-1');
    expect(assign).toHaveBeenCalledWith('/layout?v=cockpit&g=castra-clausa');
  });

  it('a game past onboarding only gets "Open the Floor Plan" (a link, no write)', async () => {
    const fetchMock = serve(snapOf([], { phase: 'production' }));
    window.history.replaceState(null, '', '/decide?g=castra-clausa&d=look.art');
    const { findByText, container } = await act(async () => render(<DecideApp />));
    await findByText('Which art style?');
    await act(async () => { fireEvent.click(finish(container)); });
    const go = sheet(container)!.querySelector('[data-testid="dc-complete-go"]') as HTMLAnchorElement;
    expect(go.tagName).toBe('A');
    expect(go.textContent).toBe('Open the Floor Plan');
    expect(go.getAttribute('href')).toBe('/layout?v=cockpit&g=castra-clausa');
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('opens by itself when "Skip for now" finds no other decision waiting on the owner', async () => {
    serve(snapOf(['look.art']));
    window.history.replaceState(null, '', '/decide?g=castra-clausa&d=look.art');
    const { findByText, getByText, container } = await act(async () => render(<DecideApp />));
    await findByText('Which art style?');
    expect(sheet(container)).toBeNull();
    await act(async () => { fireEvent.click(getByText('Skip for now')); });
    expect(sheet(container)).not.toBeNull();
  });
});
