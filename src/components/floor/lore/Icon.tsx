/** The few line icons the Stripboard draws (the prototype's `Catalog.icon` paths, 24-unit grid, stroke only). */
const PATHS = {
  search: 'M18 18l4 4M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  info: 'M12 16v-4h-1m1-4v.1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  back: 'M20 12H4m6-6-6 6 6 6',
  open: 'M4 12h15m-6-6 6 6-6 6',
  close: 'M6 6l12 12M18 6L6 18',
  copy: 'M9 9h11v12H9zM5 15H4V3h11v2',
  check: 'M5 12l5 5L20 6',
  record: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4',
  rows: 'M3 6h18M3 12h18M3 18h18',
} as const;

export function Icon({ name, size = 16 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <path d={PATHS[name]} />
    </svg>
  );
}
