/** One pane on a phone: the holes, the board or the chosen entry; Esc and Back step out the way the owner came in. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import LoreBoard, { type LoreSelection } from '@/components/floor/lore/LoreBoard';
import { fixtureSource } from '@/components/floor/data/floorSource';
import { forgetViews } from '@/components/floor/lore/session';
import { navigate, useFloorAt } from '@/components/floor/shell/route';

const real = window.matchMedia;
beforeEach(() => {
  window.history.replaceState(null, '', '/?at=codex');
  window.matchMedia = ((q: string) => ({ matches: q.includes('720px'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); forgetViews(); window.matchMedia = real; });

/** The room as the shell holds it: the selection is the address's, and choosing replaces it. */
function Room() {
  const at = useFloorAt();
  const selection = at.layer === 'item' ? { kind: at.kind as LoreSelection['kind'], key: at.key } : null;
  return <LoreBoard source={fixtureSource} gameId="rtai" room="codex" onOpen={() => {}} selection={selection}
    onSelect={(s) => navigate(s ? { layer: 'item', room: 'codex', kind: s.kind, key: s.key } : { layer: 'room', room: 'codex' }, 'replace')} />;
}
async function mount() {
  const r = render(<Room />);
  await waitFor(() => expect(r.container.querySelector('[data-board]')).not.toBeNull(), { timeout: 5000 });
  return r.container;
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const press = async (c: HTMLElement, sel: string) => { fireEvent.click(c.querySelector(sel) as Element); await settle(); };
const esc = async () => { act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })); }); await settle(); };
const pane = (c: HTMLElement) => c.querySelector('[data-testid="floor-lore"]')?.getAttribute('data-pane');

describe('the lore room on a phone', () => {
  it('starts on the holes and switches to the board', async () => {
    const c = await mount();
    expect(pane(c)).toBe('holes');
    expect(c.querySelector<HTMLButtonElement>('[data-pane-to="entry"]')?.disabled).toBe(true);
    await press(c, '[data-pane-to="board"]');
    expect(pane(c)).toBe('board');
  });

  it('Esc goes from the entry to the board, then to the holes', async () => {
    const c = await mount();
    await press(c, '[data-pane-to="board"]');
    await press(c, '[data-r] [data-z="n"]');
    expect(pane(c)).toBe('entry');
    await esc();
    expect(pane(c)).toBe('board');
    await esc();
    expect(pane(c)).toBe('holes');
  });

  it('the browser\u2019s Back walks the same way', async () => {
    const c = await mount();
    await press(c, '[data-pane-to="board"]');
    await press(c, '[data-r] [data-z="n"]');
    await act(async () => { window.history.back(); });
    await settle();
    expect(pane(c)).toBe('board');
    await act(async () => { window.history.back(); });
    await settle();
    expect(pane(c)).toBe('holes');
  });

  it('a hole opens the entry, and "All holes" returns to the list', async () => {
    const c = await mount();
    await press(c, '[data-hole-id]');
    expect(pane(c)).toBe('entry');
    await press(c, '[data-clear]');
    expect(pane(c)).toBe('holes');
    expect(c.querySelector('[data-hole-id]')).not.toBeNull();
  });

  it('a second press on the chosen row shows it again and keeps it chosen', async () => {
    const c = await mount();
    await press(c, '[data-pane-to="board"]');
    await press(c, '[data-r] [data-z="n"]');
    await esc();
    await press(c, '[data-r] [data-z="n"]');
    expect(pane(c)).toBe('entry');
  });

  it('a gauge\u2019s figure leads to the board', async () => {
    const c = await mount();
    await press(c, '[data-gauge="places"] button[aria-label*="missing"]');
    expect(pane(c)).toBe('board');
    expect(c.querySelector('[data-show="missing"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('a wide window has no pane switch', async () => {
    window.matchMedia = real;
    const c = await mount();
    expect(pane(c)).toBeNull();
    expect(c.querySelector('[data-pane-to]')).toBeNull();
  });
});
