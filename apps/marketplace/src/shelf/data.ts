// Build-time projections for the shelf (server components only: this module imports the JSON through
// src/data/load.ts). Client islands get the results as props.
import { artSizes, getCoverArt, getGames, getGenres, getPlatform, getRealGameArt } from '@m/data/load';
import type { FrameworkId, Genre, SampleGame } from '@m/data/types';
import type { RealGame, ShelfFramework, ShelfGame, ShelfGenre } from './types';

export function toShelfGame(g: SampleGame): ShelfGame {
  const art = getCoverArt(g.id);
  return {
    id: g.id,
    title: g.title,
    maker: g.maker,
    framework: g.framework,
    genre: g.genre,
    lengthMinutes: g.lengthMinutes,
    session: g.session,
    logline: g.logline,
    ai: g.ai,
    rating: g.rating,
    commercial: g.commercial,
    ...(g.fanWork ? { fanWork: g.fanWork } : {}),
    tags: g.tags,
    checks: g.certificate.checks,
    releasedOrder: g.releasedOrder,
    art: { src: art.src, srcSet: art.srcSet },
  };
}

export function toShelfGenre(g: Genre): ShelfGenre {
  return { id: g.id, framework: g.framework, name: g.name, icon: g.icon, img: g.img, hook: g.hook, knows: g.knows, ask: g.ask };
}

/** The certified games of the store (stage C): every sample is `gated`, so all 240. */
export function storeGames(): ShelfGame[] {
  return getGames().filter((g) => g.certificate.state === 'gated').map(toShelfGame);
}

export function shelfGenres(framework?: FrameworkId): ShelfGenre[] {
  return getGenres(framework).map(toShelfGenre);
}

/** The two genre frameworks, in shelf order (platform.json's `more` row is a planned framework, not a shelf). */
export function shelfFrameworks(): ShelfFramework[] {
  return getPlatform()
    .frameworks.slice(0, 2)
    .map((f) => ({ id: f.id as FrameworkId, name: f.name }));
}

export function realGame(): RealGame {
  return { title: getPlatform().realGameInDevelopment.title, art: getRealGameArt() };
}

/** `srcset` for a key-art image under /art/shelf/ (`story`, `backcover`, ...), smallest first, from artSizes.json. */
export function shelfArtSet(name: string): string {
  const s = artSizes.shelf[name];
  if (!s) throw new Error(`no shelf art ${name}`);
  const base = artSizes.base.shelf;
  const out: string[] = [];
  if (s.s) out.push(`${base}${name}-s.webp ${s.s.w}w`);
  if (s.m) out.push(`${base}${name}-m.webp ${s.m.w}w`);
  if (s.full) out.push(`${base}${name}.webp ${s.full.w}w`);
  return out.join(', ');
}

/** `srcset` for a genre drawing (`gg-racing`): -s and full, as the scene hero asks for them. */
export function genreArtSet(img: string): string {
  const s = artSizes.genres[img];
  if (!s?.s || !s.full) throw new Error(`no genre art ${img}`);
  const base = artSizes.base.genres;
  return `${base}${img}-s.webp ${s.s.w}w, ${base}${img}.webp ${s.full.w}w`;
}
