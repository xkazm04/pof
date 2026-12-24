/** The folded game switcher also says that other games wait for the owner, and never counts an unread one as none. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { GameSwitch } from '@/components/floor/shell/GameSwitch';
import type { GameTab } from '@/components/floor/shell/Header';

afterEach(cleanup);

const game = (id: string, count?: number): GameTab => ({ id, title: id.toUpperCase(), line: '', hint: id, ...(count === undefined ? {} : { waiting: { count } }) });
function closed(...games: GameTab[]) {
  const { container } = render(<GameSwitch games={games} gameId={games[0].id} onGame={() => {}} />);
  const button = container.querySelector('[data-role="app-game-menu"]') as HTMLButtonElement;
  return { name: button.getAttribute('aria-label'), mark: button.querySelector('[data-role="app-game-elsewhere"]')?.textContent ?? null };
}

it('adds up what waits in the other games, beside the open game own number', () => {
  expect(closed(game('a', 3), game('b', 40), game('c', 25))).toEqual({ name: 'Game: A, 3 things need you, 65 more in other games. Choose another', mark: '+65' });
});

it('says at least while a game is not counted or can not be read', () => {
  expect(closed(game('a'), game('b', 2), game('c'))).toEqual({ name: 'Game: A, at least 2 more in other games. Choose another', mark: '+2' });
});

it('shows nothing for none, and claims no total for games it has not counted', () => {
  expect(closed(game('a', 1), game('b', 0))).toEqual({ name: 'Game: A, 1 thing needs you. Choose another', mark: null });
  cleanup();
  expect(closed(game('a', 1), game('b'))).toEqual({ name: 'Game: A, 1 thing needs you. Choose another', mark: null });
});
