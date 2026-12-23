/**
 * The room surfaces' line icons (the prototype's `catalog.js` `paths`; Q0 D34 kept one set). Decorative only:
 * every icon sits beside a word.
 */
const PATHS = {
  search: 'M18 18l4 4M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  filter: 'M3 5h18M6 12h12M9 19h6',
  more: 'M6 9l6 6 6-6',
  right: 'M9 5l7 7-7 7',
  left: 'M15 5l-7 7 7 7',
  info: 'M12 16v-4h-1m1-4v.1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  list: 'M3 5h3m4 0h11M3 12h3m4 0h11M3 19h3m4 0h11',
  close: 'M6 6l12 12M18 6L6 18',
  open: 'M4 12h15m-6-6 6 6-6 6',
  back: 'M20 12H4m6-6-6 6 6 6',
  sort: 'M8 3v18m-5-5 5 5 5-5M16 21V3m-5 5 5-5 5 5',
  photo: 'M3 4h18v16H3zM3 16l5-6 6 7 3-4 4 4M15 8h.1',
  model: 'M12 2.5l8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3zM3.5 7.3L12 12l8.5-4.7M12 12v9.5',
  video: 'M3 5h18v14H3zM10 9.2v5.6l4.8-2.8z',
  book: 'M12 6q-5-3-10-1v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  file: 'M6 2h8l5 5v15H6zM14 2v5h5M9 12h7M9 16h6',
  check: 'M5 12l5 5L20 6',
  expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  chart: 'M4 5v14h17M9 14V8m5 6V3m5 11v-4',
  grid: 'M3 4h7v7H3zM14 4h7v7h-7zM3 14h7v6H3zM14 14h7v6h-7z',
  cards: 'M3 5h18v14H3zM3 10h18M8 14h8',
  up: 'M12 20V5m-6 6 6-6 6 6',
  down: 'M12 4v15m-6-6 6 6 6-6',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" className={className}>
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The rail's back chevron and the door chevron (the prototype's `l1.js` `ICON`). */
export function Chevron({ dir, size }: { dir: 'left' | 'right'; size: number }) {
  return (
    <svg viewBox={dir === 'left' ? '0 0 20 20' : '0 0 16 16'} width={size} height={size} aria-hidden="true">
      <path d={dir === 'left' ? 'M12 4l-6 6 6 6' : 'M6 3l5 5-5 5'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
