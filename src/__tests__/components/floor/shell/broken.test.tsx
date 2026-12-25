/** A part of the Floor Plan that throws takes that part, never the page or the owner's words. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import FloorApp from '@/components/floor/FloorApp';
import { DIALOG_CLOSED } from '@/components/floor/shell/held';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';

const broken = vi.hoisted(() => new Set<string>());
const throwing = vi.hoisted(() => <P extends object>(name: string, Real: (p: P) => unknown) => function Throwing(p: P) {
  if (broken.has(name)) throw new Error(`${name} fell over`);
  const Part = Real as unknown as (p: P) => null;
  return <Part {...p} />;
});
vi.mock('@/components/floor/hall/HallApp', async (real) => ({ default: throwing('hall', (await real<{ default: () => null }>()).default) }));
vi.mock('@/components/floor/lore/LoreBoard', async (real) => ({ default: throwing('lore', (await real<{ default: () => null }>()).default) }));
vi.mock('@/components/floor/story/StoryRoom', async (real) => ({ default: throwing('story', (await real<{ default: () => null }>()).default) }));
vi.mock('@/components/floor/combat/CombatRoom', async (real) => ({ default: throwing('combat', (await real<{ default: () => null }>()).default) }));
vi.mock('@/components/floor/shell/Header', async (real) => ({ Header: throwing('header', (await real<{ Header: () => null }>()).Header) }));
vi.mock('@/components/floor/find/FindDialog', async (real) => ({ FindDialog: throwing('find', (await real<{ FindDialog: () => null }>()).FindDialog) }));

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({ success: false, error: 'offline' }) })));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { cleanup(); broken.clear(); thoughtMemory.forget(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

const open = (at: string) => {
  window.history.replaceState(null, '', `/?g=rtai&sample=1${at ? `&at=${at}` : ''}`);
  return render(<FloorApp gameId="rtai" title="RTAI" />);
};
const card = () => document.querySelector('[data-role="broken"]');
const button = (name: string) => screen.getByRole('button', { name });

describe('a layer that throws', () => {
  it.each([
    ['hall', 'hall', 'The Hall'], ['lore', 'codex', 'The lore'], ['story', 'story-map', 'The Story map'], ['combat', 'combat-lab', 'The Combat lab'],
  ])('keeps the header and the unsent words: %s', async (part, at, what) => {
    thoughtMemory.change('rtai', { text: 'Half a thought' });
    broken.add(part);
    open(at);
    await waitFor(() => expect(card()).not.toBeNull(), { timeout: 20_000 });
    expect(card()?.textContent).toContain(`${what} could not be shown`);
    expect(card()?.textContent).toContain('Nothing you recorded was changed.');
    expect(card()?.querySelector('details')?.open).toBe(false);
    expect(card()?.querySelector('details')?.textContent).toContain(`${part} fell over`);
    expect(button('Find anything')).toBeTruthy();
    expect(button('Add')).toBeTruthy();
    expect(thoughtMemory.of('rtai').text).toBe('Half a thought');

    // Trying again while it still throws stays on the card; once it is whole, the layer is back.
    await act(async () => { fireEvent.click(button('Try again')); });
    await waitFor(() => expect(card()).not.toBeNull());
    broken.clear();
    await act(async () => { fireEvent.click(button('Try again')); });
    await waitFor(() => expect(card()).toBeNull(), { timeout: 20_000 });
  }, 60_000);

  it('leaves the address behind, and another place forgets the fault', async () => {
    broken.add('hall');
    open('hall');
    await waitFor(() => expect(card()).not.toBeNull(), { timeout: 20_000 });
    await act(async () => { fireEvent.click(button('Open the Floor Plan')); });
    expect(new URLSearchParams(window.location.search).get('at')).toBeNull();
    expect(card()).toBeNull();
  }, 60_000);
});

describe('the header', () => {
  it('that throws leaves the rest of the page', async () => {
    broken.add('header');
    open('hall');
    await waitFor(() => expect(document.querySelector('[data-testid="floor-hall"]')).not.toBeNull(), { timeout: 20_000 });
    expect(card()?.textContent).toContain('The top bar could not be shown');
  }, 60_000);
});

describe('a dialog', () => {
  it('that throws is closed to its page, which says so', async () => {
    open('');
    broken.add('find');
    await act(async () => { fireEvent.click(button('Find anything')); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(card()).toBeNull();
    expect(document.body.textContent).toContain(DIALOG_CLOSED);
  }, 60_000);
});
