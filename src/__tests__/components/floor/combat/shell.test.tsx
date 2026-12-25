/** The Combat lab inside the Floor Plan: its own layer, its name in the breadcrumb, the title and the footer. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import FloorApp from '@/components/floor/FloorApp';
import { forgetCombatViews } from '@/components/floor/combat/session';
import { fixtureSource } from '@/components/floor/data/floorSource';
import { ok } from '@/types/result';
import { bigCombat } from './bigCombat';
import { at, button, cell, click, press, settle } from './mapRoom';

let asked: string[] = [];
beforeEach(() => {
  asked = [];
  vi.stubGlobal('fetch', vi.fn((url: string) => { asked.push(String(url)); return Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({ success: false, error: 'offline' }) }); }));
  vi.spyOn(fixtureSource, 'combat').mockResolvedValue(ok(bigCombat(18, 12, 'rtai')));
});
afterEach(() => { cleanup(); forgetCombatViews(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

const crumbs = (c: Element) => c.querySelector('nav[aria-label="Breadcrumb"]')?.textContent ?? '';
const foot = (c: Element) => c.querySelector('[data-role="app-footer"]')?.textContent ?? '';

describe('the Combat lab on the Floor Plan', () => {
  it('is named by the breadcrumb, title and footer, and Esc steps back once each time, over the real layer', async () => {
    const error = vi.spyOn(console, 'error');
    window.history.replaceState(null, '', '/?g=rtai&sample=1&at=combat-lab');
    const { container: c } = render(<FloorApp gameId="rtai" title="RTAI" />);
    await waitFor(() => expect(c.querySelector('[data-role="combat-grid"]')).not.toBeNull(), { timeout: 10000 });
    expect(crumbs(c)).toContain('Combat lab');
    expect(document.title).toContain('Combat lab');
    expect(foot(c)).toContain('Combat lab');
    expect(foot(c)).toContain('Floor Plan');
    for (const [r, col] of [[0, 0], [4, 5], [17, 11]] as const) {
      await click(cell(c, r, col));
      expect(c.querySelector('[data-role="combat-pair"]')).not.toBeNull();
      expect(foot(c)).toContain('Clear selection');
    }
    expect(at()).toContain('combat-lab/pair:');
    expect(c.querySelector('[data-testid="floor-l2"]')).toBeNull();
    expect(asked.some((u) => /\/floor\/(l1|l2)\/(combat-lab|pair)\//.test(u))).toBe(false);
    await press('Escape');
    await waitFor(() => expect(foot(c)).toContain('Floor Plan'));
    expect(at()).toBe('combat-lab');
    await press('Escape');
    await waitFor(() => expect(at()).toBeNull());
    expect(error).not.toHaveBeenCalled();
  }, 60000);

  it('opens a weapon named by a link, with its copy of the address', async () => {
    const written: string[] = [];
    Object.assign(navigator, { clipboard: { writeText: async (t: string) => { written.push(t); } } });
    window.history.replaceState(null, '', '/?g=rtai&sample=1&at=combat-lab/weapon:weapons-0');
    const { container: c } = render(<FloorApp gameId="rtai" title="RTAI" />);
    await waitFor(() => expect(c.querySelector('[data-role="combat-side"]')).not.toBeNull(), { timeout: 10000 });
    await act(async () => {});
    await click(button(c, 'Copy a link') as HTMLElement);
    expect(written[0]).toContain('?g=rtai&at=combat-lab/weapon:weapons-0');
  }, 60000);

  it('is a door of the Weapons room, followed in the app', async () => {
    window.history.replaceState(null, '', '/?g=rtai&sample=1&at=weapons');
    const { container: c } = render(<FloorApp gameId="rtai" title="RTAI" />);
    const door = () => c.querySelector<HTMLAnchorElement>('[data-testid="room-combat-lab"]');
    await waitFor(() => expect(door()).not.toBeNull(), { timeout: 10000 });
    await click(door() as HTMLElement);
    expect(at()).toBe('combat-lab');
    await waitFor(() => expect(c.querySelector('[data-role="combat-grid"]')).not.toBeNull(), { timeout: 10000 });
  }, 60000);

  it('is a door of any room whose records the test names', async () => {
    const test = bigCombat(3, 3, 'rtai');
    test.results[0].enemies[0].page = { room: 'characters', kind: 'record', key: 'x' };
    vi.mocked(fixtureSource.combat).mockResolvedValue(ok(test));
    window.history.replaceState(null, '', '/?g=rtai&sample=1&at=characters');
    const { container: c } = render(<FloorApp gameId="rtai" title="RTAI" />);
    await waitFor(() => expect(c.querySelector('[data-testid="room-combat-lab"]')).not.toBeNull(), { timeout: 10000 });
  }, 60000);

  it('is found by name, and so is the Story map', async () => {
    window.history.replaceState(null, '', '/?g=rtai&sample=1');
    const { container: c } = render(<FloorApp gameId="rtai" title="RTAI" />);
    await waitFor(() => expect(c.querySelector('button[aria-label="Find anything"]')).not.toBeNull(), { timeout: 10000 });
    await click(c.querySelector('button[aria-label="Find anything"]') as HTMLElement);
    const found = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent?.includes(name));
    const type = async (text: string) => { fireEvent.change(document.querySelector('[role="combobox"]') as HTMLElement, { target: { value: text } }); await settle(); };
    await type('story map');
    await waitFor(() => expect(found('Story map')).toBeDefined(), { timeout: 20000 });
    await type('combat lab');
    await waitFor(() => expect(found('Combat lab')).toBeDefined(), { timeout: 20000 });
    await click(found('Combat lab') as HTMLElement);
    await waitFor(() => expect(at()).toBe('combat-lab'));
  }, 60000);
});
