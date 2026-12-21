/** The few line icons the Stripboard draws (the prototype's `Catalog.icon` paths, 24-unit grid, stroke only). */
const PATHS = {
  search: 'M18 18l4 4M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  info: 'M12 16v-4h-1m1-4v.1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  back: 'M20 12H4m6-6-6 6 6 6',
  open: 'M4 12h15m-6-6 6 6-6 6',
  close: 'M6 6l12 12M18 6L6 18',
} as const;

export function Icon({ name, size = 16 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <path d={PATHS[name]} />
    </svg>
  );
}
