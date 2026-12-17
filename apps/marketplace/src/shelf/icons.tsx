// The shelf's icon set (prototype core.js `iconPaths`/`ico`, genres.js `genreIco`), drawn on a 24-unit grid.
// No hooks: usable from server components and client islands.
import type { ShelfGame, ShelfGenre } from './types';

const PATHS = {
  up: 'M12 21V3m-7 7 7-7 7 7',
  copy: 'M9 8h12v13H9zM5 16H3V3h12v2',
  pointer: 'M3 3l7 18 3-8 8-3zM14 14l6 6M4 13l-2 2M13 4l2-2',
  right: 'M4 12h16m-7-7 7 7-7 7',
  left: 'M20 12H4m7-7-7 7 7 7',
  next: 'm9 5 7 7-7 7',
  prev: 'm15 5-7 7 7 7',
  down: 'm5 9 7 7 7-7',
  close: 'm5 5 14 14m0-14L5 19',
  plus: 'M4 12h16M12 4v16',
  check: 'm4 12 5 5L20 6',
  bolt: 'M14 2 4 14h7l-1 8 10-13h-7z',
  play: 'M6 4v16l13-8z',
  pause: 'M8 5v14m8-14v14',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  time: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  seal: 'm12 2 8 3v6q0 7-8 11-8-4-8-11V5zM8 12l3 3 5-6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list: 'M3 6h18M3 12h18M3 18h18',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  tune: 'M3 7h3m4 0h11m0 10h-3m-4 0H3M6 4v6h4V4zM14 14v6h4v-6z',
  download: 'M4 16v4h16v-4m-8-13v12m-5-5 5 5 5-5',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  external: 'M5 19 19 5M6 5h13v13',
  star: 'M12 1C13.5 9 15 10 23 12 15 14 13.5 15 12 23 10.5 15 9 14 1 12 9 10 10.5 9 12 1Z',
  speaker: 'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q7 7 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6',
  shuffle: 'M3 6h3c6 0 6 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3',
  studio: 'M3 4h18v13H3zM9 21h6m-3-4v4M7 8l3 3-3 2m6 0h4',
} as const;

export type IconName = keyof typeof PATHS;

const FILLED: ReadonlySet<IconName> = new Set(['play', 'star']);

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={FILLED.has(name) ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** A genre glyph (path data from data/genres.json). */
export function GenreIcon({ path, size = 16 }: { path: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

/** The genre glyph of a game, or bolt/book by session when the genre is unknown (prototype `gicon`). */
export function GameGenreIcon({ game, genre, size = 16 }: { game: ShelfGame; genre: ShelfGenre | undefined; size?: number }) {
  return genre ? <GenreIcon path={genre.icon} size={size} /> : <Icon name={game.session === 'runs' ? 'bolt' : 'book'} size={size} />;
}
