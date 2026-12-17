// The sample data and the art it points at: counts, cross-references, value domains, and that every
// file a manifest names exists in public/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import crateManifest from '@m/crate/artManifest.json';
import {
  artSizes,
  getCoverArt,
  getFrameworkIds,
  getGame,
  getGames,
  getGenre,
  getGenres,
  getPlatform,
  getRealGameArt,
  getStageB,
  type ArtSize,
} from '@m/data/load';

const APP = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = path.join(APP, 'public');
const served = (url: string) => path.join(PUBLIC, ...url.split('/').filter(Boolean));
const missing = (urls: Iterable<string>) => [...urls].filter((u) => !fs.existsSync(served(u)));
const raw = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(APP, 'data', name), 'utf8'));

/** JSON paths whose value is null (the convention is: omit the key). */
function nulls(v: unknown, at = '$'): string[] {
  if (v === null) return [at];
  if (Array.isArray(v)) return v.flatMap((x, i) => nulls(x, `${at}[${i}]`));
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => nulls(x, `${at}.${k}`));
  return [];
}

describe('sample games', () => {
  const games = getGames();

  it('has 240 games with unique ids g000..g239', () => {
    expect(games).toHaveLength(240);
    expect(new Set(games.map((g) => g.id)).size).toBe(240);
    games.forEach((g, i) => expect(g.id).toBe(`g${String(i).padStart(3, '0')}`));
  });

  it('every game names a genre that exists, in its own framework', () => {
    const bad = games.filter((g) => getGenre(g.genre)?.framework !== g.framework).map((g) => `${g.id}:${g.genre}`);
    expect(bad).toEqual([]);
  });

  it('stage B names nine existing games', () => {
    expect(getStageB().map((g) => g.id)).toEqual(['g000', 'g001', 'g002', 'g003', 'g004', 'g005', 'g006', 'g007', 'g008']);
    expect(getGame('g000')?.title).toBe('The Lighthouse Ledger');
    expect(getGame('nope')).toBeUndefined();
  });

  it('values stay inside the domains the types declare', () => {
    for (const g of games) {
      expect(['decision-story', 'web-action']).toContain(g.framework);
      expect(['one-sitting', 'runs']).toContain(g.session);
      expect(['none', 'player', 'developer', 'device']).toContain(g.ai.mode);
      expect(['authored', 'required']).toContain(g.ai.fallback);
      expect(['everyone', 'teen', 'mature', 'adult']).toContain(g.rating.audience);
      expect(g.certificate.state).toBe('gated');
      expect(typeof g.commercial).toBe('boolean');
      expect(g.lengthMinutes).toBeGreaterThan(0);
      if (g.fanWork) {
        expect(g.commercial).toBe(false); // only free games may be fan works
        expect(g.fanWork.sources.length).toBeGreaterThan(0);
      }
    }
  });

  it('absent values are omitted keys, never null', () => {
    expect(nulls(raw('games.json'))).toEqual([]);
    expect(nulls(raw('platform.json'))).toEqual([]);
    expect(nulls(raw('genres.json'))).toEqual([]);
  });
});

describe('genres and frameworks', () => {
  it('has 16 genres, eight per framework, with unique ids and every merged field', () => {
    const genres = getGenres();
    expect(genres).toHaveLength(16);
    expect(new Set(genres.map((g) => g.id)).size).toBe(16);
    for (const fw of getFrameworkIds()) expect(getGenres(fw)).toHaveLength(8);
    for (const g of genres) {
      expect(g.group).toBe(g.framework === 'decision-story' ? 'decision' : 'action');
      for (const field of ['name', 'short', 'screen', 'img', 'hook', 'ask', 'icon'] as const) expect(g[field], `${g.id}.${field}`).toBeTruthy();
      expect(g.knows.length).toBeGreaterThan(0);
      expect(g.icon).toMatch(/^M[\d .,A-Za-z-]+$/);
    }
  });

  it('the two shelf frameworks exist in platform.json', () => {
    const ids = getPlatform().frameworks.map((f) => f.id);
    for (const fw of getFrameworkIds()) expect(ids).toContain(fw);
  });
});

describe('art on disk', () => {
  it('every cover the data needs exists (xs and s for all 240; full only for wide covers)', () => {
    const urls: string[] = [];
    for (const g of getGames()) {
      const s = artSizes.covers[g.id];
      expect(s?.xs && s.s, g.id).toBeTruthy();
      const art = getCoverArt(g.id);
      urls.push(art.src, ...art.srcSet.split(', ').map((c) => c.split(' ')[0]!));
    }
    expect(missing(urls)).toEqual([]);
    for (const id of getStageB().map((g) => g.id)) expect(artSizes.covers[id]?.full, id).toBeTruthy();
  });

  it('every file artSizes.json lists exists, at the size it records', () => {
    const urls: string[] = [];
    const suffix = { xs: '-xs', s: '-s', m: '-m', full: '', thumb: '-t' } as const;
    for (const bucket of ['covers', 'genres', 'shelf', 'gtai'] as const) {
      for (const [name, sizes] of Object.entries(artSizes[bucket])) {
        for (const [size, dim] of Object.entries(sizes) as [string, ArtSize | undefined][]) {
          expect(dim && dim.w > 0 && dim.h > 0, `${bucket}/${name}/${size}`).toBeTruthy();
          urls.push(`${artSizes.base[bucket]}${name}${suffix[size as keyof typeof suffix]}.webp`);
        }
      }
    }
    expect(urls.length).toBeGreaterThan(500);
    expect(missing(urls)).toEqual([]);
  });

  it('every genre image exists in all three sizes', () => {
    const urls = getGenres().flatMap((g) => ['', '-s', '-xs'].map((s) => `${artSizes.base.genres}${g.img}${s}.webp`));
    expect(missing(urls)).toEqual([]);
  });

  it('GTAI concept art and its thumbnails exist', () => {
    const art = getRealGameArt();
    expect(art).toHaveLength(4);
    expect(missing(art.flatMap((a) => [a.src, a.thumb]))).toEqual([]);
  });

  it('every Crate art key has both sizes on disk', () => {
    const entries = Object.entries(crateManifest as Record<string, { set: number; l: string; s: string }>);
    expect(entries.length).toBe(102);
    expect(missing(entries.flatMap(([, e]) => [e.l, e.s]))).toEqual([]);
    expect(new Set(entries.map(([, e]) => e.set))).toEqual(new Set([1, 2]));
  });

  it('the shared files and the shelf svgs exist', () => {
    expect(missing(['/art/poof.svg', '/art/paper.png', '/art/shelf/pop.svg', '/art/shelf/brush.svg'])).toEqual([]);
  });
});
