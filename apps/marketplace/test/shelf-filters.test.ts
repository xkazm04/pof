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
