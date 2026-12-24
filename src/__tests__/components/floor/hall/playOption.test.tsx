/** A playable option in the Hall: nothing runs until Play, the frame only runs scripts, and there is always a way out. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OptionActions } from '@/components/floor/hall/OptionActions';
import type { Variant } from '@/components/floor/hall/docket';

const SRC = '/api/games/g/studio/file/ex-1/r-1/A/index.html?play=1';
const v = (over: Partial<Variant> = {}): Variant => ({
  id: 'v-1', label: 'A', ref: 'R1 · A', round: 1, kind: 'spike', summary: 'Runs', recommended: false, verdict: 'none', picked: false,
  media: [], spike: true, gameId: 'g', entry: SRC, ...over,
});

let status = 200;
beforeEach(() => {
  status = 200;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('/studio/option')
    ? new Response(JSON.stringify({ success: true, data: { id: 'v-1', body: 'The whole text', files: [], unshown: [{ name: 'A/rig.blend', why: 'Poof does not open .blend files.' }] } }))
    : new Response(null, { status }))));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const frame = () => document.querySelector('iframe');

it('starts nothing until Play, then frames the page with scripts only and a close control outside it', async () => {
  render(<OptionActions v={v()} />);
  expect(frame()).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Play R1 · A' }));
  await waitFor(() => expect(frame()).not.toBeNull());
  const f = frame()!;
  expect(f.getAttribute('src')).toBe(SRC);
  expect(f.getAttribute('sandbox')).toBe('allow-scripts');
  expect(f.getAttribute('referrerpolicy')).toBe('no-referrer');
  expect(f.getAttribute('allow')).toBe('gamepad');
  const out = screen.getByRole('button', { name: 'Close the player' });
  expect(out.tabIndex).toBe(0);
  expect(f.contains(out)).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: /Stop/ }));
  expect(frame()).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Play again/ }));
  await waitFor(() => expect(frame()).not.toBeNull());
  fireEvent.click(out);
  expect(frame()).toBeNull();
  expect(screen.queryByTestId('hall-player')).toBeNull();
});

it('says when the page does not load', async () => {
  status = 404;
  render(<OptionActions v={v()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Play R1 · A' }));
  expect((await screen.findByRole('alert')).textContent).toContain('This page did not load. Its page is not there any more.');
  expect(frame()).toBeNull();
});

it('opens the whole option and names a file that can not be shown', async () => {
  render(<OptionActions v={v({ entry: undefined, kind: 'text', longer: true, unshown: 1 })} />);
  expect(screen.getByText('1 file can not be shown')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Open all of R1 · A' }));
  expect((await screen.findByText('The whole text')).textContent).toBe('The whole text');
  expect(screen.getByTestId('hall-option').textContent).toContain('A/rig.blend: Poof does not open .blend files.');
});
