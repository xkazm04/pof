/**
 * A Poof server for Find's tests: every game id answers with the RTAI fixture, with tags and 304 like the routes, and
 * can be told to fail, to lose a room or to change. It counts what was asked.
 */
import { vi } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';

export interface Served { l0: ReturnType<typeof floorFixture>['l0']; rooms: Map<string, unknown>; hall: ReturnType<typeof floorFixture>['hall']; directory: unknown; lore: unknown; down: Map<string, number> }
export const games = new Map<string, Served>();
export const asked: string[] = [];

export function served(gameId: string): Served {
  let g = games.get(gameId);
  if (!g) {
    const x = structuredClone(floorFixture('rtai'));
    x.l0.meta.title = gameId;
    g = { l0: x.l0, rooms: new Map(x.l1.map((c) => [c.node, c])), hall: x.hall, directory: { index: x.l2.index, entries: [], rooms: {} }, lore: x.lore ?? null, down: new Map() };
    games.set(gameId, g);
  }
  return g;
}

const answer = (status: number, body: unknown, etag?: string) => ({
  status, headers: { get: (h: string) => (h === 'etag' ? etag ?? null : null) }, json: async () => body,
});

export function serve(): void {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => {
    asked.push(url);
    const [, gameId, rest] = /^\/api\/games\/([^/]+)\/floor\/?(.*)$/.exec(url) ?? [];
    const g = served(gameId);
    const part = rest === '' ? 'l0' : rest.startsWith('l1/') ? `room:${decodeURIComponent(rest.slice(3))}` : rest;
    const code = g.down.get(part);
    if (code) return answer(code, { success: false, error: `${part} is down` });
    const data = part === 'l0' ? g.l0 : part.startsWith('room:') ? g.rooms.get(part.slice(5)) ?? null : part === 'hall' ? g.hall : part === 'lore' ? g.lore : part === 'directory' ? g.directory : null;
    const text = JSON.stringify(data);
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
    const tag = `"${h}:${text.length}"`;
    if (init?.headers?.['If-None-Match'] === tag) return answer(304, null);
    return answer(200, { success: true, data: JSON.parse(text) }, tag);
  }));
}
