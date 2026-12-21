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
    window.history.replaceState(null, '', '/layout?v=cockpit&g=rtai&at=codex');
    const { container } = render(<FloorApp gameId="rtai" title="RTAI" />);
    await waitFor(() => expect(container.querySelectorAll('[data-role="lore-lifeline-row"]').length).toBeGreaterThan(0));
    const board = container.querySelector('[data-testid="floor-lore"]');
    act(() => navigate({ layer: 'item', room: 'codex', kind: 'cast', key: 'rivet' }, 'replace'));
    expect(container.querySelector('[data-testid="floor-lore"]')).toBe(board);
    expect(container.querySelector('[data-role="app-footer"]')).not.toBeNull();
    expect(asked.some((u) => /\/floor\/l2\/cast\//.test(u))).toBe(false);
  });

  it('a deep link to a selection never mounts the record page', async () => {
    window.history.replaceState(null, '', '/layout?v=cockpit&g=rtai&at=codex/cast:rivet');
    const { container } = render(<FloorApp gameId="rtai" title="RTAI" />);
    await waitFor(() => expect(container.querySelector('[data-testid="floor-lore"]')).not.toBeNull());
    expect(container.querySelector('[data-testid="floor-l2"]')).toBeNull();
    expect(asked.some((u) => /\/floor\/l2\/cast\//.test(u))).toBe(false);
  });
});
