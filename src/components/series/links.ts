export const CARRY_ROOM = 'carries-over';

export function seriesHref(id: string, options: { part?: string; entry?: string } = {}): string {
  const query = new URLSearchParams();
  if (options.part) query.set('part', options.part);
  if (options.entry) query.set('entry', options.entry);
  const search = query.toString();
  return `/series/${encodeURIComponent(id)}${search ? '?' + search : ''}`;
}

export function sourceHref(id: string, game: string, node: string): string {
  return `${seriesHref(id)}/source?${new URLSearchParams({ game, node })}`;
}
