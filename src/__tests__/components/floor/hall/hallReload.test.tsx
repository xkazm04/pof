/** A reload of the tab does not lose an answer the owner had not sent; what was sent does not come back as a draft. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp from '@/components/floor/hall/HallApp';
import { fixtureSource } from '@/components/floor/data/floorSource';
import { hallMemory } from '@/components/floor/hall/hallMemory';

const G = 'castra-clausa';
const PITCH = { kind: 'decision', id: `${G}:vision.pitch` } as const;
beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify({ success: true, data: url.endsWith('/gate') ? { token: 't' } : { inboxId: 'ib-1' } }), { status: 200 })));
});
afterEach(() => { cleanup(); hallMemory.forget(); window.sessionStorage.clear(); vi.unstubAllGlobals(); });

const note = (c: HTMLElement) => c.querySelector('[data-role="hall-reply-bar"] textarea') as HTMLTextAreaElement;
const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
async function open() {
  const view = render(<HallApp source={fixtureSource} gameId={G} item={PITCH} onSelect={vi.fn()} onExit={vi.fn()} onOpen={vi.fn()} />);
  await waitFor(() => expect(note(view.container)).toBeTruthy());
  await act(async () => {});
  return view;
}
function reload() { cleanup(); act(() => hallMemory.reload()); }

it('brings the note and the pick back after a reload', async () => {
  const first = await open();
  fireEvent.change(note(first.container), { target: { value: 'Half a thought about the arena' } });
  key('2');
  const picked = hallMemory.of(G).drafts[PITCH.id].pick;
  expect(picked).not.toBe('');
  reload();
  const again = await open();
  expect(note(again.container).value).toBe('Half a thought about the arena');
  expect(hallMemory.of(G).drafts[PITCH.id]).toMatchObject({ pick: picked, note: 'Half a thought about the arena', mode: 'pick' });
});

it('does not bring back what was sent', async () => {
  const first = await open();
  key('1');
  key('Enter');
  await waitFor(() => expect(hallMemory.of(G).log[0]?.status).toBe('recorded'));
  expect(hallMemory.of(G).drafts[PITCH.id]).toBeUndefined();
  expect(first.container).toBeTruthy();
  reload();
  expect(hallMemory.of(G).drafts).toEqual({});
});

it('starts empty when the stored copy cannot be read', () => {
  window.sessionStorage.setItem(`pof:hall-drafts:${G}`, '{"x":{"note":"no round"},"y":7}');
  expect(hallMemory.of(G).drafts).toEqual({});
  act(() => hallMemory.reload());
  window.sessionStorage.setItem(`pof:hall-drafts:${G}`, '{ not json');
  expect(hallMemory.of(G).drafts).toEqual({});
});
