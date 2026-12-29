'use client';

/**
 * Where the Floor Plan v2 reads its models (port seam, Director). Every surface reads through `FloorSource`, never
 * through `fetch` or the fixtures directly. `apiSource` reads `floorRoutes` through the session cache (`./floorCache`:
 * one request per model however many surfaces ask, instant back and forward, a check with the server behind it);
 * `fixtureSource` serves the approved prototype's data (tests, and a development page that asks with `?sample=1`), loaded
 * on first use so no fixture reaches a page that does not need it.
 *
 * For surfaces:
 *  - `source.peek?.l1(gameId, room)` answers what is already held, synchronously, so a surface can paint on its first
 *    render; `undefined` = nothing held (show the loading state and `await source.l1(...)`).
 *  - `invalidateFloor(gameId)` after ANY write of the page (a Hall answer, a pick, a move): the next read of every
 *    model waits for the server. The shell then hands surfaces a new `source` object, so an effect that depends on
 *    `source` reads again by itself.
 *  - `source.mediaUrl(gameId, path, { w })`: `w` = the width it is drawn at in CSS px; a small picture is then served
 *    as a small WebP instead of the full file. Leave it out for a loupe, a GIF or audio.
 *  - Hover and focus prefetch: `./prefetch`.
 */
import type { NodeAnswer } from '@/lib/game-net/net';
import type { Result } from '@/types/result';
import type { ApiResponse } from '@/types/api';
import { floorRoutes, type MediaSize } from '@/lib/floor/routes';
import type { FloorHall, FloorL0, FloorL1, FloorL2, FloorL2Index, FloorLore } from '@/lib/floor/types';
import type { FloorDirectory } from '@/lib/floor/model/directory';
import type { FloorStory } from '@/lib/floor/model/story';
import type { FloorCombat } from '@/lib/floor/model/combat';
import type { PofTheme } from '@pof-std/contracts';
import { createFloorCache, type Fetched, type ReadOpts } from './floorCache';
import { revisionOf } from './mediaWatch';
import { UI_TIMEOUTS } from '@/lib/constants';

/** What a source already holds, without waiting (`undefined` = not held). */
export interface FloorPeek {
  l0(gameId: string): FloorL0 | undefined;
  l1(gameId: string, room: string): FloorL1 | null | undefined;
  l2Index(gameId: string): FloorL2Index | undefined;
  l2(gameId: string, kind: string, key: string): FloorL2 | null | undefined;
  lore(gameId: string): FloorLore | null | undefined;
  story(gameId: string): FloorStory | null | undefined;
  combat(gameId: string): FloorCombat | null | undefined;
  hall(gameId: string): FloorHall | undefined;
  theme(gameId: string): PofTheme | null | undefined;
  directory(gameId: string): FloorDirectory | undefined;
}

export interface FloorSource {
  l0(gameId: string): Promise<Result<FloorL0, string>>;
  l1(gameId: string, room: string): Promise<Result<FloorL1 | null, string>>;
  l2Index(gameId: string): Promise<Result<FloorL2Index, string>>;
  l2(gameId: string, kind: string, key: string): Promise<Result<FloorL2 | null, string>>;
  lore(gameId: string): Promise<Result<FloorLore | null, string>>;
  /** The Story map; `null` when nobody has recorded a quest. */
  story(gameId: string): Promise<Result<FloorStory | null, string>>;
  /** The Combat lab; `null` when the game has no test run and no test arena. */
  combat(gameId: string): Promise<Result<FloorCombat | null, string>>;
  hall(gameId: string): Promise<Result<FloorHall, string>>;
  theme(gameId: string): Promise<Result<PofTheme | null, string>>;
  /** URL of a media file the page can put in `src` (fixtures resolve to the prototype's staged copies). */
  mediaUrl(gameId: string, path: string, size?: MediaSize): string;
  /** Every record with its name and picture, and the room titles, in one read (a source without it is asked room by room). */
  netNode?(gameId: string, id: string): Promise<Result<NodeAnswer, string>>;
  directory?(gameId: string): Promise<Result<FloorDirectory, string>>;
  peek?: FloorPeek;
  /** The same models, each confirmed by the server before it is answered; listeners hear of the ones that changed. */
  fresh?: FloorSource;
}

/* ------------------------------------------------------------------ the server */

/** `<art dir>` -> the version of its files, per game, as the theme answer named it (`X-Floor-Art`). */
const artVersions = new Map<string, { dir: string; v: string }>();

function noteArt(url: string, res: Response): void {
  const art = res.headers?.get('x-floor-art');
  if (!art) return;
  const at = art.lastIndexOf(' ');
  artVersions.set(url, { dir: decodeURIComponent(art.slice(0, at)), v: art.slice(at + 1) });
}

/** One conditional GET of a read route. With a tag the browser cache steps aside and a 304 reaches us as such. */
async function getModel(url: string, tag: string | undefined, given?: AbortSignal): Promise<Fetched> {
  // One limit for the headers and the body: a server that accepts and never answers must not hold the page for ever.
  const stop = new AbortController();
  let late = false;
  const limit = setTimeout(() => { late = true; stop.abort(); }, UI_TIMEOUTS.floorReadReply);
  const giveUp = () => stop.abort();
  given?.addEventListener('abort', giveUp);
  const slow = `the Poof server did not answer within ${Math.round(UI_TIMEOUTS.floorReadReply / 1000)} seconds`;
  try {
    const res = await fetch(url, { signal: stop.signal, ...(tag ? { headers: { 'If-None-Match': tag } } : {}) });
    noteArt(url, res);
    if (res.status === 304) return { status: 'same' };
    let body: ApiResponse<unknown> | null = null;
    try { body = (await res.json()) as ApiResponse<unknown>; } catch { /* reported with the status below */ }
    if (late) return { status: 'error', error: slow };
    if (!body?.success) return { status: 'error', code: res.status, error: (body && 'error' in body && body.error) || `Request failed (HTTP ${res.status})` };
    const etag = res.headers?.get('etag') ?? undefined;
    return { status: 'ok', data: body.data, ...(etag ? { tag: etag } : {}) };
  } catch (e) {
    return { status: 'error', error: late ? slow : e instanceof Error ? e.message : 'Network error' };
  } finally {
    clearTimeout(limit);
    given?.removeEventListener('abort', giveUp);
  }
}

const cache = createFloorCache(getModel);
/** The one place an answer's type is stated: the route parsed it against the same read-model schema before it left. */
const read = <T,>(gameId: string, url: string, opts?: ReadOpts) => cache.read(gameId, url, opts) as Promise<Result<T, string>>;
const held = <T,>(url: string) => cache.peek(url)?.data as T | undefined;

/** After a write: nothing held for the game (every game when omitted) is shown as current until the server answers. */
export const invalidateFloor = (gameId?: string): void => cache.invalidate(gameId);
/** The owner asks again: reads still on their way are given up and sent anew. */
export const retryReads = (): void => cache.retry();
/** The server may have moved on: ask again for these models of the game; listeners hear about the ones that changed. */
export const refreshFloor = (gameId: string, urls: readonly string[]): void => { for (const url of urls) void cache.read(gameId, url, { refresh: true }); };
/** Called with the url of a model that changed on the server, or with nothing after an invalidation. */
export const subscribeFloor = (gameId: string, cb: (url?: string) => void): (() => void) => cache.subscribe(gameId, cb);

/** The game's models whose last read failed, and when that changes. */
export const readFailures = (gameId: string) => cache.failures(gameId);
export const subscribeFailures = (gameId: string, cb: () => void): (() => void) => cache.subscribeFailures(gameId, cb);

const directoryOf = (g: string, opts?: ReadOpts) => read<FloorDirectory>(g, floorRoutes.directory(g), opts);

/** The read models, read one way (`opts`). */
const models = (opts?: ReadOpts) => ({
  l0: (g: string) => read<FloorL0>(g, floorRoutes.l0(g), opts),
  l1: (g: string, room: string) => read<FloorL1 | null>(g, floorRoutes.l1(g, room), opts),
  // The index travels with the directory: rooms and the Desk share one request.
  l2Index: async (g: string): Promise<Result<FloorL2Index, string>> => { const d = await directoryOf(g, opts); return d.ok ? { ok: true, data: d.data.index } : d; },
  l2: (g: string, kind: string, key: string) => read<FloorL2 | null>(g, floorRoutes.l2(g, kind, key), opts),
  lore: (g: string) => read<FloorLore | null>(g, floorRoutes.lore(g), opts),
  story: (g: string) => read<FloorStory | null>(g, floorRoutes.story(g), opts),
  combat: (g: string) => read<FloorCombat | null>(g, floorRoutes.combat(g), opts),
  hall: (g: string) => read<FloorHall>(g, floorRoutes.hall(g), { verify: true, ...opts }),
  theme: (g: string) => read<PofTheme | null>(g, floorRoutes.theme(g), opts),
  directory: (g: string) => directoryOf(g, opts),
  netNode: (g: string, id: string) => read<NodeAnswer>(g, `/api/games/${encodeURIComponent(g)}/net/node?id=${encodeURIComponent(id)}`, { verify: true, ...opts }),
});

const mediaUrl: FloorSource['mediaUrl'] = (g, path, size) => {
  const art = artVersions.get(floorRoutes.theme(g));
  const url = floorRoutes.media(g, path, { ...size, ...(art && path.startsWith(`${art.dir}/`) ? { v: art.v } : {}) });
  const revision = revisionOf(g, path);
  return revision ? `${url}&r=${revision}` : url;
};

export const apiSource: FloorSource = {
  ...models(),
  fresh: { ...models({ refresh: true }), mediaUrl },
  mediaUrl,
  peek: {
    l0: (g) => held(floorRoutes.l0(g)),
    l1: (g, room) => held(floorRoutes.l1(g, room)),
    l2Index: (g) => held<FloorDirectory>(floorRoutes.directory(g))?.index,
    l2: (g, kind, key) => held(floorRoutes.l2(g, kind, key)),
    lore: (g) => held(floorRoutes.lore(g)),
    story: (g) => held(floorRoutes.story(g)),
    combat: (g) => held(floorRoutes.combat(g)),
    hall: (g) => held(floorRoutes.hall(g)),
    theme: (g) => held(floorRoutes.theme(g)),
    directory: (g) => held(floorRoutes.directory(g)),
  },
};

/* ------------------------------------------------------------------ the fixtures */

type Fixtures = typeof import('@/lib/floor/fixtures');
type Fixture = ReturnType<Fixtures['floorFixture']>;
let fixtures: Promise<Fixtures> | null = null;
const loadFixtures = () => (fixtures ??= import('@/lib/floor/fixtures'));

async function fromFixture<T>(gameId: string, pick: (f: Fixture) => T): Promise<Result<T, string>> {
  const fx = await loadFixtures();
  return fx.isFixtureGameId(gameId) ? { ok: true, data: pick(fx.floorFixture(gameId)) } : { ok: false, error: `no fixture for ${gameId}` };
}

export const fixtureSource: FloorSource = {
  l0: (g) => fromFixture(g, (f) => f.l0),
  l1: (g, room) => fromFixture(g, (f) => f.l1.find((c) => c.node === room) ?? null),
  l2Index: (g) => fromFixture(g, (f) => f.l2.index),
  l2: (g, kind, key) => fromFixture(g, (f) => f.l2.pages.find((p) => p.item.kind === kind && p.key === key) ?? null),
  lore: (g) => fromFixture(g, (f) => f.lore ?? null),
  story: (g) => fromFixture(g, () => null),
  combat: (g) => fromFixture(g, () => null),
  hall: (g) => fromFixture(g, (f) => f.hall),
  theme: async (g) => { const fx = await loadFixtures(); return { ok: true, data: fx.isFixtureGameId(g) ? fx.fixtureTheme(g) : null }; },
  mediaUrl: (g, path) => floorRoutes.media(g, path),
};
