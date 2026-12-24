/**
 * The lore room keeps ONE mount (lane SHELL, from LORE's finding): a selection lives in the address as an `item`, and
 * must not remount the Stripboard, drop the footer, or ask the L2 route for a record that is not one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import FloorApp from '@/components/floor/FloorApp';
import { navigate } from '@/components/floor/shell/route';

let asked: string[] = [];
beforeEach(() => {
  asked = [];
  vi.stubGlobal('fetch', vi.fn((url: string) => { asked.push(String(url)); return Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({ success: false, error: 'offline' }) }); }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

describe('the lore room', () => {
  it('a selection keeps the board mounted and the footer in place', async () => {
    window.history.replaceState(null, '', '/layout?v=cockpit&g=rtai&sample=1&at=codex');
    const { container } = render(<FloorApp gameId="rtai" title="RTAI" />);
    await waitFor(() => expect(container.querySelectorAll('[data-role="lore-lifeline-row"]').length).toBeGreaterThan(0));
    const board = container.querySelector('[data-testid="floor-lore"]');
    act(() => navigate({ layer: 'item', room: 'codex', kind: 'cast', key: 'rivet' }, 'replace'));
    expect(container.querySelector('[data-testid="floor-lore"]')).toBe(board);
    expect(container.querySelector('[data-role="app-footer"]')).not.toBeNull();
    expect(asked.some((u) => /\/floor\/l2\/cast\//.test(u))).toBe(false);
  });

  it('a deep link to a selection never mounts the record page', async () => {
    window.history.replaceState(null, '', '/layout?v=cockpit&g=rtai&sample=1&at=codex/cast:rivet');
    const { container } = render(<FloorApp gameId="rtai" title="RTAI" />);
    await waitFor(() => expect(container.querySelector('[data-testid="floor-lore"]')).not.toBeNull());
    expect(container.querySelector('[data-testid="floor-l2"]')).toBeNull();
    expect(asked.some((u) => /\/floor\/l2\/cast\//.test(u))).toBe(false);
  });
});

describe('the footer on a full lore record', () => {
  const foot = (c: HTMLElement) => c.querySelector('[data-role="app-footer"]');
  const side = (c: HTMLElement, dir: string) => foot(c)?.querySelector<HTMLButtonElement>(`button[aria-label^="${dir}: "]`);
  const key = () => new URLSearchParams(window.location.search).get('at');

  it('names the records beside it instead of rooms, steps without growing history, and Esc is the board', async () => {
    window.history.replaceState(null, '', '/layout?v=cockpit&g=rtai&sample=1&at=codex/cast:rivet/record');
    const { container: c } = render(<FloorApp gameId="rtai" title="RTAI" />);
    await waitFor(() => expect(foot(c)?.textContent).toMatch(/Characters\d+ of \d+/));
    expect(foot(c)?.textContent).toContain('Lore');
    expect(foot(c)?.textContent).not.toContain('Partial'); // the board has its own key, in its own words
    expect(foot(c)?.textContent).not.toContain('wing');
    const step = side(c, 'Next') ?? side(c, 'Previous');
    const name = step?.getAttribute('aria-label')?.split(': ')[1];
    const before = window.history.length;
    act(() => step?.click());
    expect(key()).toMatch(/^codex\/cast:.+\/record$/);
    expect(key()).not.toBe('codex/cast:rivet/record');
    expect(window.history.length).toBe(before);
    expect(c.querySelector('nav[aria-label="Breadcrumb"] [aria-current="page"]')?.textContent).toBe(name);
  });

  it('a row that is only selected still has the rooms beside it', async () => {
    window.history.replaceState(null, '', '/layout?v=cockpit&g=rtai&sample=1&at=codex/cast:rivet');
    const { container: c } = render(<FloorApp gameId="rtai" title="RTAI" />);
    await waitFor(() => expect(foot(c)?.textContent).toContain('wing'));
    expect(foot(c)?.textContent).toContain('Clear selection');
  });

  it('on a phone it steps out of a pane, as the room\u2019s own Esc does', async () => {
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('720px'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    try {
      window.history.replaceState(null, '', '/layout?v=cockpit&g=rtai&sample=1&at=codex/cast:rivet');
      const { container: c } = render(<FloorApp gameId="rtai" title="RTAI" />);
      const pane = () => c.querySelector('[data-testid="floor-lore"]')?.getAttribute('data-pane');
      const out = () => [...(foot(c)?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.startsWith('Esc'));
      await waitFor(() => expect(pane()).toBe('entry'));
      expect(out()?.textContent).toBe('EscBack');
      act(() => out()?.click());
      expect(pane()).toBe('board');
      expect(out()?.textContent).toBe('EscBack');
      act(() => out()?.click());
      expect(pane()).toBe('holes');
      expect(key()).toBe('codex');
      expect(out()?.textContent).toBe('EscFloor Plan');
    } finally { window.matchMedia = real; }
  });
});
