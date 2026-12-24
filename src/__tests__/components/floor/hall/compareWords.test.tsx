/** Compare with words: two texts have the window; a text beside a picture stands in its frame; pictures can be stepped. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MatchCompare, type CompareItem } from '@/components/floor/hall/MatchCompare';
import type { ClipClock } from '@/components/floor/hall/parts';

afterEach(cleanup);

const clips: ClipClock = { t: 0, playing: false, seek: () => {}, toggle: () => {}, group: { t: 0, playing: false, onSeek: () => {}, onPlay: () => {} } };
const words = (id: string): CompareItem => ({ id, label: id, ref: id, round: 1, title: `Title ${id}`, text: `Long words of ${id}` });
const show = (items: CompareItem[]) => render(<MatchCompare title="Menus" items={items} state={{ left: items[0].id, right: items[1].id, pair: true, wipe: false }} picked="" clips={clips}
  media={(p) => p} onState={vi.fn()} onPick={vi.fn()} onClose={vi.fn()} />);

it('gives two texts the window, without an empty stage', () => {
  show([words('A'), words('B')]);
  const dialog = screen.getByTestId('hall-match');
  expect(dialog.querySelector('img')).toBeNull();
  expect(dialog.textContent).toContain('Long words of A');
  expect(dialog.textContent).toContain('Long words of B');
  expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull();
});

it('shows a picture and a text side by side, each once, and steps through several pictures', () => {
  const pictured: CompareItem = {
    ...words('A'), cover: { path: '/one.png', kind: 'image' },
    variant: { id: 'A', label: 'A', ref: 'A', round: 1, kind: 'image', summary: 'Title A', recommended: false, verdict: 'none', picked: false, spike: false, gameId: 'g',
      media: [{ path: '/one.png', kind: 'image' }, { path: '/two.png', kind: 'image' }] },
  };
  show([pictured, words('B')]);
  const src = () => screen.getByTestId('hall-match').querySelector('[class*="view"] img')!.getAttribute('src');
  expect(screen.getByTestId('hall-match').querySelector('[data-role="hall-match-words"]')!.textContent).toContain('Long words of B');
  expect(screen.getAllByText('Long words of B')).toHaveLength(1);
  expect(src()).toBe('/one.png');
  fireEvent.click(screen.getByRole('button', { name: 'Next picture of A' }));
  expect(src()).toBe('/two.png');
});
