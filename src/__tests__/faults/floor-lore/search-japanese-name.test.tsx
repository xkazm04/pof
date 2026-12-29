import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import LoreBoard from '@/components/floor/lore/LoreBoard';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { forgetViews } from '@/components/floor/lore/session';
import { floorFixture } from '@/lib/floor/fixtures';

afterEach(() => {
  cleanup();
  forgetViews();
});

it('filters the board when the owner searches for a character by their Japanese name', async () => {
  const lore = structuredClone(floorFixture('rtai').lore!);
  const wanted = '\u5C0F\u6625';
  const other = '\u5927\u5730';
  lore.characters[0].name = wanted;
  lore.characters[1].name = other;
  const source: FloorSource = { ...fixtureSource, lore: async () => ({ ok: true, data: lore }) };

  render(<LoreBoard source={source} gameId="rtai" room="codex" onOpen={() => {}} />);
  const board = within(await screen.findByRole('grid'));
  const search = screen.getByRole('searchbox');
  expect(board.getByText(other)).not.toBeNull();

  fireEvent.change(search, { target: { value: wanted } });

  expect(board.getByText(wanted)).not.toBeNull();
  expect(board.queryByText(other)).toBeNull();
});
