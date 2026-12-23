/** A room that opens inside another (the dialogue lines in Quests) has one name everywhere on the page. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import FloorApp from '@/components/floor/FloorApp';

beforeEach(() => { vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({ success: false, error: 'offline' }) }))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

it('the breadcrumb, the page, the side list and the tab title say the same room', async () => {
  window.history.replaceState(null, '', '/layout?v=cockpit&g=rtai&sample=1&at=dialogue');
  const { container: c } = render(<FloorApp gameId="rtai" title="RTAI" />);
  const text = (sel: string) => c.querySelector(sel)?.textContent ?? '';
  await waitFor(() => expect(text('[data-role="l1-mast"] h1')).toBe('Quests'));
  expect(text('nav[aria-label="Breadcrumb"] [aria-current="page"]')).toBe('Quests');
  expect(text('[data-role="l1-rail"] [aria-current="page"]')).toContain('Quests');
  expect(document.title).toMatch(/^Quests · /);
});
