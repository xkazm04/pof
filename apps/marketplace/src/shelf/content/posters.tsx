// Stage B's nine posters (prototype market.js `covers` and `engraving`), in the order of games.json `stageB`.
// Each: the title split over two lines, the poster's tone and shade (token variables, the prototype's
// colours by value), where the key art sits, and the engraved motif drawn beside the title.
import type { ReactNode } from 'react';

export interface Poster {
  readonly top: string;
  readonly bottom: string;
  /** CSS colour values (token variables). */
  readonly tone: string;
  readonly shade: string;
  /** object-position of the key art, in percent. */
  readonly x: number;
  readonly y: number;
  /** The engraving's strokes, on a 110 x 90 grid. */
  readonly motif: ReactNode;
}

export const POSTERS: readonly Poster[] = [
  {
    top: 'The lighthouse', bottom: 'Ledger', tone: 'var(--c-ffe285)', shade: 'var(--c-061827)', x: 78, y: 37,
    motif: <path d="M7 68Q30 49 54 68T102 68M12 80Q30 64 54 80T98 80M43 58l4-29h16l4 32M45 16h20v13H45zM39 16l16-9 16 9zM4 35l33-14-32-3m102 17L74 21l32-3" />,
  },
  {
    top: 'Paper', bottom: 'Moth', tone: 'var(--c-ffc576)', shade: 'var(--c-230a30)', x: 50, y: 50,
    motif: <path d="M52 45 14 12 3 22 17 51 9 68 23 84 54 57 86 83 99 68 92 49 107 20 94 13 54 44zM48 53l-32-2m39-1 35-2M41 16l13 28 13-27" />,
  },
  {
    top: 'Salt &', bottom: 'Static', tone: 'var(--c-ff5937)', shade: 'var(--c-190203)', x: 50, y: 43,
    motif: <path d="M3 47h18l7-21 7 39 7-30 6 46 8-74 8 62 8-42 7 29 6-16 5 7h17" />,
  },
  {
    top: 'Orbit', bottom: 'Courier', tone: 'var(--c-eeff11)', shade: 'var(--c-041229)', x: 65, y: 40,
    motif: (
      <>
        <circle cx="55" cy="45" r="31" />
        <ellipse cx="55" cy="45" rx="56" ry="13" transform="rotate(-25 55 45)" />
        <path d="m76 12 3-10 2 10 9 1-9 3-2 9-3-9-8-2Z" fill="currentColor" />
        <circle cx="26" cy="16" r="4" />
      </>
    ),
  },
  {
    top: 'Glass', bottom: 'Orchard', tone: 'var(--c-abffb8)', shade: 'var(--c-073932)', x: 56, y: 47,
    motif: <path d="M56 31Q26 14 20 42T43 83l13-4 12 4Q96 69 89 41T56 31zM57 30q-5-17-19-24M56 27Q56 5 84 6 80 28 56 27M76 45l3-10m4 8H69" />,
  },
  {
    top: 'Low tide', bottom: 'Detective', tone: 'var(--c-ffb04e)', shade: 'var(--c-082736)', x: 32, y: 44,
    motif: (
      <>
        <circle cx="43" cy="36" r="29" />
        <circle cx="43" cy="36" r="21" />
        <path d="m63 59 26 26 9-9-29-24M29 36q2-9 11-12" />
      </>
    ),
  },
  {
    top: 'Signal', bottom: 'Garden', tone: 'var(--c-fff348)', shade: 'var(--c-181744)', x: 64, y: 58,
    motif: (
      <>
        <path d="M55 82V25M54 61Q25 61 24 40 51 39 54 61ZM56 72Q88 70 88 47 64 44 56 72ZM43 33Q31 22 43 12M33 40Q13 23 34 3M67 33Q79 22 67 12M77 40Q97 23 76 3" />
        <circle cx="55" cy="23" r="5" />
      </>
    ),
  },
  {
    top: 'Bramble', bottom: 'Court', tone: 'var(--c-ffd472)', shade: 'var(--c-23071a)', x: 32, y: 35,
    motif: <path d="M55 5v76M23 82h64M9 26l46-10 46 10M24 24 7 57h35L23 24M7 57q17 22 35 0m43-33L68 57h35L84 24M68 57q17 22 35 0" />,
  },
  {
    top: 'Nine', bottom: 'fold', tone: 'var(--c-eeff11)', shade: 'var(--c-1c0440)', x: 55, y: 40,
    motif: <path d="m55 5 46 40-46 40-46-40ZM55 18l31 27-31 27-31-27ZM55 32l14 13-14 13-14-13Z" />,
  },
];
