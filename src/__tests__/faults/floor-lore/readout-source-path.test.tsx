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

it('keeps the story words and removes the file path in a focused facet preview', async () => {
  const lore = structuredClone(floorFixture('rtai').lore!);
  const character = lore.characters[0];
  const facet = 'identity';
  const passage = 'She guards the northern gate';
  const path = 'notes/guard.md';
  character.facets[facet] = {
    ...character.facets[facet],
    state: 'done',
    source: path + ':7',
    excerpt: passage + ' (see ' + path + ').',
    note: '',
  };
  const source: FloorSource = { ...fixtureSource, lore: async () => ({ ok: true, data: lore }) };

  render(<LoreBoard source={source} gameId="rtai" room="codex" onOpen={() => {}} />);
  const board = await screen.findByRole('grid');
  const row = within(board).getAllByRole('row').find((entry) => entry.dataset.key === 'cast:' + character.id)!;
  fireEvent.focus(within(row).getByRole('gridcell', { name: /identity/i }));
  const preview = board.querySelector('[data-role="lore-readout"]')?.textContent;

  expect(preview).toContain(passage);
  expect(preview).not.toContain(path);
});

