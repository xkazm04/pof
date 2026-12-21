/** The Hall's line icons (prototype `docket.js` + `catalog.js` path sets, one component). Decorative: aria-hidden. */
const PATHS = {
  inbox: 'M4 4h16l2 10v6H2v-6zM2 14h6l1.5 3h5l1.5-3h6',
  decision: 'M6 3h12l3 5-9 13L3 8zM3 8h18M9 8l3 13 3-13-3-5-3 5',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 1 1-6 0zM5 10v2a7 7 0 1 0 14 0v-2M12 19v3M9 22h6',
  ops: 'M9 6h12M9 12h12M9 18h12M2 5l2 2 2.5-3M2 11l2 2 2.5-3M3 18h2',
  clock: 'M3 4v5h5M3 9a9 9 0 1 1 0 6M12 7v5l3 2',
  problem: 'M12 3 1.8 20h20.4zM12 9v4m0 3v.2',
  cross: 'M3 6h3c6 0 6 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 3-2 4-3M14 9c2-3 3-3 7-3m-4 4 4-4-4-4',
  play: 'M6 3.5v17l14-8.5z', pause: 'M6 4h3v16H6zM15 4h3v16h-3z',
  note: 'M15 6l3 3M5 16 17 4q1-1 2 0l1 1q1 1 0 2L8 19l-5 2zM13 21h8',
  compare: 'M4 5h4v14H3V5zM16 5h5v14h-5zM12 2v20',
  wipe: 'M4 5h16v14H4zM12 2v20M8 9v6M16 9v6',
  hold: 'M8 3h8l-1 7 3 3v2H6v-2l3-3zM12 15v7',
  keep: 'M9 21H4V10h5m0 0c3-4 3-8 5-8 3 0 1 6 1 7h4q3 0 2 3l-2 7q-.5 2-3 2H9z',
  drop: 'M9 3H4v11h5m0 0c3 4 3 8 5 8 3 0 1-6 1-7h4q3 0 2-3l-2-7q-.5-2-3-2H9z',
  ext: 'M5 19 19 5M7 5h12v12', down: 'M12 4v16m-6-6 6 6 6-6', up: 'M12 20V4m-6 6 6-6 6 6',
  arrow: 'M3 12h17m-7-7 7 7-7 7', undo: 'M3 10h11q6 0 6 6v3M9 4l-6 6 6 6',
  wave: 'M2 10v4m4-8v12m4-15v18m4-14v10m4-12v14m4-9v4',
  chat: 'M3 4h18v13H9l-6 5zM7 9h10M7 12h5',
  sun: 'M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3',
  plus: 'M4 12h16M12 4v16', minus: 'M4 12h16',
  link: 'M8 12a5 5 0 0 1 5-5h4a5 5 0 0 1 0 10h-2M16 12a5 5 0 0 1-5 5H7A5 5 0 0 1 7 7h2',
  agent: 'M5 7h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V9q0-2 2-2zM12 3v4M8 12v3m8-3v3M1 12v3m22-3v3',
  keys: 'M2 5h20v14H2zM6 9h.5m3 0h.5m3.5 0h.5m3 0h.5M6 12h.5m3 0h.5m3.5 0h.5m3 0h.5M9 15h6',
  search: 'M18 18l4 4M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  filter: 'M3 5h18M6 12h12M9 19h6', more: 'M6 9l6 6 6-6', right: 'M9 5l7 7-7 7', left: 'M15 5l-7 7 7 7',
  info: 'M12 16v-4h-1m1-4v.1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  list: 'M3 5h3m4 0h11M3 12h3m4 0h11M3 19h3m4 0h11',
  close: 'M6 6l12 12M18 6L6 18', back: 'M20 12H4m6-6-6 6 6 6',
  photo: 'M3 4h18v16H3zM3 16l5-6 6 7 3-4 4 4M15 8h.1',
  reset: 'M4 11a8 8 0 1 1 1 5M4 4v7h7', file: 'M6 2h8l5 5v15H6zM14 2v5h5M9 12h7M9 16h6',
  check: 'M5 12l5 5L20 6', expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  star: 'M12 3l2.8 5.9 6.5 1-4.7 4.5 1.1 6.5-5.7-3-5.7 3 1.1-6.5-4.7-4.5 6.5-1z',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 17 }: { name: IconName; size?: number }) {
  const solid = name === 'play' || name === 'pause';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={solid ? 'currentColor' : 'none'} stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: 'middle', flexShrink: 0 }}>
      <path d={PATHS[name]} />
    </svg>
  );
}
