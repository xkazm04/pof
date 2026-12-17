/* Which drawing is needed when, and which size of it this screen deserves.
   The story is seven chapters (the rail's segments). Every drawing belongs to the chapter where it first appears, and
   the page fetches them by chapter, one chapter ahead of the reader, instead of all 102 on load.
   test/crate-art.test.ts keeps the table honest against pose(): a drawing may never be needed in a chapter before the
   one it is listed under. */
import { END } from './scenes';

/** Where each chapter starts on the story clock (and the last one ends). */
export const CHAPTER_BOUNDS: readonly number[] = [0, 47.5, 138.5, 234, 268, 326, 347, END];
export const CHAPTER_COUNT = CHAPTER_BOUNDS.length - 1;

/** The chapter (0..6) a point on the story clock is in. */
export function chapterAt(T: number): number {
  let c = 0;
  while (c < CHAPTER_COUNT - 1 && T >= CHAPTER_BOUNDS[c + 1]) c++;
  return c;
}

/** The drawings, by the chapter that first shows them, in the order they first appear. */
export const ART_BY_CHAPTER: readonly (readonly string[])[] = [
  /* 0 */ ['crate', 'sit', 'puff1', 'puff4', 'puff5', 'puff6', 'haul', 'push', 'read', 'puff2', 'puff3', 'page', 'note', 'flag', 'plane', 'star', 'pad', 'die', 'seal', 'gear', 'raven', 'key', 'coin', 'point', 'books', 'db', 'station', 'mode1', 'mode2', 'mode3'],
  /* 1 */ ['ruler', 'pencil', 'compass', 'castle', 'dragon', 'lighthouse', 'tree', 'speakers', 'inkpot', 'coffee', 'eraser', 'draw', 'pen', 'scope', 'stamp', 'egg', 'ghost', 'giant', 'hand', 'fly0', 'cheer', 'fly1', 'fly2', 'fly3', 'skater', 'witch', 'knight', 'styleA', 'styleB', 'styleC', 'tape', 'organ', 'conduct', 'engine', 'lever', 'wrench', 'plug'],
  /* 2 */ ['book', 'dragonpoly', 'roar', 'sculpt', 'flip', 'mic', 'chest', 'sword', 'map', 'owl', 'post', 'fox'],
  /* 3 */ ['toy', 'lever2', 'watch', 'bug', 'net', 'jar'],
  /* 4 */ ['fly', 'clouds', 'rocks', 'waveA', 'waveB', 'buoy', 'bottle', 'gull', 'ship', 'hook'],
  /* 5 */ ['desk', 'house', 'lock', 'tokens', 'palm'],
  /* 6 */ ['ladder', 'shield'],
];

/** drawing name -> the chapter it is fetched for. */
export const ART_CHAPTER: Readonly<Record<string, number>> = Object.fromEntries(ART_BY_CHAPTER.flatMap((names, c) => names.map((n) => [n, c])));

/** How far ahead of the reader's chapter the page fetches: the next chapter's drawings are in before it starts. */
export const CHAPTERS_AHEAD = 1;

/** The newest chapter whose drawings should be fetched for a reader at story time T (or heading for it). */
export const wantedChapter = (T: number): number => Math.min(CHAPTER_COUNT - 1, chapterAt(T) + CHAPTERS_AHEAD);

/** The two sizes of every drawing: the manifest's `l` (large) and `s` (about half the width). */
export type ArtSize = 'l' | 's';

/** Rendered long side, in device pixels, at or below which the small drawings are sharp enough. Measured, not guessed:
    at 1366x768 x DPR 1 the small set visibly softens the pen hatching (ship rails, waves; 17-stop pass, mean absolute
    difference up to 5.6 against the large set, pen lines 1 px wide), so a laptop keeps the large drawings. Only a
    picture of 900 px or less on its long side (a narrow window, a phone that stays on the Crate) gets the small set. */
export const SMALL_ART_MAX_PX = 900;

/** Which size to fetch for a canvas that renders `renderLongSidePx` device pixels on its long side.
    `override` is the `?art=l` / `?art=s` query flag, for screenshots and measurements. */
export function artSize(renderLongSidePx: number, override?: string | null): ArtSize {
  if (override === 'l' || override === 's') return override;
  return renderLongSidePx <= SMALL_ART_MAX_PX ? 's' : 'l';
}
