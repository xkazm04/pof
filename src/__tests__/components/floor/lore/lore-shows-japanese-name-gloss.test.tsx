import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import LoreBoard from '@/components/floor/lore/LoreBoard';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { forgetViews } from '@/components/floor/lore/session';
import { floorFixture } from '@/lib/floor/fixtures';

afterEach(() => {
  cleanup();
  forgetViews();
});

it('shows the Japanese name supplied as the gloss for an internal place ID', async () => {
  const name = '\u6708\u898B\u5C71';
  const id = 'district_01';
  const lore = structuredClone(floorFixture('rtai').lore!);
  const place = lore.places[0];
  place.name = id + ' (' + name + ')';
  const source: FloorSource = { ...fixtureSource, lore: async () => ({ ok: true, data: lore }) };

  render(<LoreBoard source={source} gameId="rtai" room="codex" onOpen={() => {}} />);
  const board = within(await screen.findByRole('grid'));
  const row = board.getAllByRole('row').find((entry) => entry.dataset.key === 'place:' + place.id)!;
  const displayedName = within(row).getByRole('rowheader').textContent;

  expect(displayedName).not.toContain(id);
  expect(displayedName).toContain(name);
});
