// The store's address: what a link to a filtered shelf carries, and what it refuses to.
import { describe, expect, it } from 'vitest';
import { shelfFrameworks, shelfGenres, storeGames } from '@m/shelf/data';
import { readAddress, writeAddress } from '@m/shelf/preview/store/address';
import { matched, tagChoices, type Filters } from '@m/shelf/preview/store/filters';

const catalog = { frameworks: shelfFrameworks(), genres: shelfGenres() };
const games = storeGames();
const tags = tagChoices(games, false).map(([t]) => t);
const adultTags = tagChoices(games, true).map(([t]) => t).filter((t) => !tags.includes(t));
const trip = (f: Filters) => readAddress(writeAddress('', f, tags), catalog, tags);

describe('the store’s address', () => {
  it('brings every filter back, and with it the same games', () => {
    const f: Filters = { query: 'rain', time: 'short', ai: 'none', audience: 'teen', access: 'Free', fallback: 'authored', work: 'original', sort: 'az', tag: tags[0]!, safe: 'clean', type: 'decision-story' };
    expect(trip(f)).toEqual({ ...f, open: true });
    const some: Filters = { genre: 'racing', type: 'web-action', time: 'short' };
    expect(trip(some)).toEqual(some);
    expect(matched(games, false, trip(some), catalog)).toEqual(matched(games, false, some, catalog));
  });

  it('keeps the old links: ?genre= sets the genre and its framework', () => {
    expect(readAddress('?genre=racing&view=list', catalog, tags)).toEqual({ genre: 'racing', type: 'web-action' });
    expect(readAddress('?genre=racing&type=decision-story', catalog, tags).type).toBe('web-action');
  });

  it('keeps the old links: a tag that is spelled another way now still filters', () => {
    expect(readAddress('?tag=cosy', catalog, tags)).toEqual({ tag: 'cozy', open: true });
    const every = new Set(games.flatMap((g) => g.tags));
    for (const [was, now] of [['cosy', 'cozy'], ['creepy-cosy', 'creepy-cozy'], ['colourful', 'colorful'], ['defence', 'defense'], ['favours', 'favors'], ['flatshare', 'roommates'],
      ['funfair', 'carnival'], ['harbour', 'harbor'], ['honour', 'honor'], ['labour', 'labor'], ['sledge', 'sled'], ['theatre', 'theater']] as const) {
      expect(every.has(was)).toBe(false);
      expect(every.has(now)).toBe(true);
      expect(readAddress(`?tag=${was}`, catalog, tags)).toEqual(readAddress(`?tag=${now}`, catalog, tags));
    }
  });

  it('never carries the 18+ choice, nor a tag that only adult games have', () => {
    expect(writeAddress('', { audience: 'adult' }, tags)).toBe('');
    expect(readAddress('?audience=adult', catalog, tags)).toEqual({});
    for (const t of adultTags) {
      expect(writeAddress('', { tag: t }, tags)).toBe('');
      expect(readAddress(`?tag=${t}`, catalog, tags)).toEqual({});
    }
  });

  it('ignores what it does not know, and leaves other names alone', () => {
    expect(readAddress('?genre=nope&time=forever&ai=<b>&tag=zzz&sort=__proto__', catalog, tags)).toEqual({});
    expect(writeAddress('?view=list&from=mail&time=long', {}, tags)).toBe('view=list&from=mail');
  });
});
