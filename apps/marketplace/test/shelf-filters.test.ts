// The store's filters as pure functions over the 240 samples: what a press leaves on the shelf.
import { describe, expect, it } from 'vitest';
import { shelfFrameworks, shelfGenres, storeGames } from '@m/shelf/data';
import * as filters from '@m/shelf/preview/store/filters';

const catalog = { frameworks: shelfFrameworks(), genres: shelfGenres() };
const games = storeGames();
const count = (f: filters.Filters, adult = false) => filters.matched(games, adult, f, catalog).length;

describe('choosing a framework', () => {
  it('drops a genre of the other framework, which would leave nothing', () => {
    expect(count({ type: 'decision-story', genre: 'racing' })).toBe(0);
    const next = filters.withFramework({ genre: 'racing', time: 'short' }, 'decision-story', catalog);
    expect(next).toMatchObject({ type: 'decision-story', genre: '', time: 'short' });
    expect(count({ ...next, time: '' })).toBeGreaterThan(50);
  });

  it('keeps a genre of its own framework, and any genre when both are shown', () => {
    expect(filters.withFramework({ genre: 'racing' }, 'web-action', catalog).genre).toBe('racing');
    expect(filters.withFramework({ genre: 'racing' }, '', catalog).genre).toBe('racing');
  });
});

describe('the note under the shelf', () => {
  it('follows the gate: locked, then shown', () => {
    expect(filters.shelfNote(224, 16, false)).toBe('224 sample games are open to everyone. 16 adult ones stay behind the date-of-birth check.');
    expect(filters.shelfNote(224, 16, true)).toBe('All 240 sample games are shown, the 16 adult ones included.');
  });
});

describe('the 18+ gate and a picked tag', () => {
  const chosen: filters.Filters = { genre: 'horror', type: 'decision-story', time: 'short', sort: 'az' };

  it('passing the gate adds 18+ to what was chosen instead of replacing it', () => {
    expect(filters.withAdult(chosen)).toEqual({ ...chosen, audience: 'adult' });
    expect(count(filters.withAdult({}), true)).toBe(16);
  });

  it('hiding adult games clears the 18+ audience and nothing the visitor still sees', () => {
    expect(filters.withoutAdult({ ...chosen, audience: 'adult' }, games)).toMatchObject({ ...chosen, audience: '' });
    expect(filters.withoutAdult({ ...chosen, audience: 'teen' }, games).audience).toBe('teen');
    const open = filters.tagChoices(games, false).map(([t]) => t);
    const adultOnly = filters.tagChoices(games, true).map(([t]) => t).find((t) => !open.includes(t));
    expect(filters.withoutAdult({ tag: open[0] }, games).tag).toBe(open[0]);
    if (adultOnly) expect(filters.withoutAdult({ tag: adultOnly }, games).tag).toBe('');
  });

  it('a tag picked in a game shows every game with it, in the chosen order', () => {
    expect(filters.onlyTag(chosen, 'cosy')).toEqual({ open: true, tag: 'cosy', sort: 'az' });
  });
});
