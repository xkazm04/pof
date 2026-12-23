/** What just happened to an answer is said over the reply bar, not on it: the note and the buttons stay in sight. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import HallApp from '@/components/floor/hall/HallApp';
import { fixtureSource } from '@/components/floor/data/floorSource';
import { hallMemory } from '@/components/floor/hall/hallMemory';

const G = 'castra-clausa';
beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => { vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))); });
afterEach(() => { cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); });

const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });

it('a refused answer is told in the box around the reply bar, before the bar', async () => {
  const { container: c } = render(<HallApp source={fixtureSource} gameId={G} item={{ kind: 'decision', id: `${G}:vision.pitch` }} onSelect={vi.fn()} onExit={vi.fn()} onOpen={vi.fn()} />);
  await waitFor(() => expect(c.querySelector('[data-role="hall-reply-bar"]')).toBeTruthy());
  await act(async () => {});
  key('1');
  key('Enter');
  const said = await waitFor(() => { const el = [...c.querySelectorAll('[role="status"]')].find((x) => /^Not recorded/.test(x.textContent ?? '')); expect(el).toBeTruthy(); return el as Element; });
  expect(said.nextElementSibling?.getAttribute('data-role')).toBe('hall-reply-bar');
  expect(said.parentElement?.getAttribute('data-role')).toBe('hall-reply');
});
