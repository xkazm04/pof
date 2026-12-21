'use client';

/**
 * Where the Floor Plan v2 reads its models (port seam, Director). Every surface reads through `FloorSource`, never
 * through `fetch` or the fixtures directly. `fixtureSource` serves the approved prototype's data (tests, dev, and
 * until the server routes exist); `apiSource` reads `floorRoutes`. The app picks one in `useFloorSource`.
 */
import { tryApiFetch } from '@/lib/api-utils';
import type { Result } from '@/types/result';
import { floorRoutes } from '@/lib/floor/routes';
import type { FloorHall, FloorL0, FloorL1, FloorL2, FloorL2Index, FloorLore } from '@/lib/floor/types';
import type { PofTheme } from '@pof-std/contracts';
import { fixtureTheme, floorFixture, isFixtureGameId } from '@/lib/floor/fixtures';

export interface FloorSource {
  l0(gameId: string): Promise<Result<FloorL0, string>>;
  l1(gameId: string, room: string): Promise<Result<FloorL1 | null, string>>;
  l2Index(gameId: string): Promise<Result<FloorL2Index, string>>;
  l2(gameId: string, kind: string, key: string): Promise<Result<FloorL2 | null, string>>;
  lore(gameId: string): Promise<Result<FloorLore | null, string>>;
  hall(gameId: string): Promise<Result<FloorHall, string>>;
  theme(gameId: string): Promise<Result<PofTheme | null, string>>;
  /** URL of a media file the page can put in `src` (fixtures resolve to the prototype's staged copies). */
  mediaUrl(gameId: string, path: string): string;
}

const ok = <T,>(value: T): Promise<Result<T, string>> => Promise.resolve({ ok: true, data: value } as Result<T, string>);
const fail = <T,>(error: string): Promise<Result<T, string>> => Promise.resolve({ ok: false, error } as Result<T, string>);

export const fixtureSource: FloorSource = {
  l0: (g) => (isFixtureGameId(g) ? ok(floorFixture(g).l0) : fail(`no fixture for ${g}`)),
  l1: (g, room) => (isFixtureGameId(g) ? ok(floorFixture(g).l1.find((c) => c.node === room) ?? null) : fail(`no fixture for ${g}`)),
  l2Index: (g) => (isFixtureGameId(g) ? ok(floorFixture(g).l2.index) : fail(`no fixture for ${g}`)),
  l2: (g, kind, key) => (isFixtureGameId(g) ? ok(floorFixture(g).l2.pages.find((p) => p.item.kind === kind && p.key === key) ?? null) : fail(`no fixture for ${g}`)),
  lore: (g) => (isFixtureGameId(g) ? ok(floorFixture(g).lore ?? null) : fail(`no fixture for ${g}`)),
  hall: (g) => (isFixtureGameId(g) ? ok(floorFixture(g).hall) : fail(`no fixture for ${g}`)),
  theme: (g) => (isFixtureGameId(g) ? ok(fixtureTheme(g)) : ok(null)),
  mediaUrl: (g, path) => floorRoutes.media(g, path),
};

export const apiSource: FloorSource = {
  l0: (g) => tryApiFetch<FloorL0>(floorRoutes.l0(g)),
  l1: (g, room) => tryApiFetch<FloorL1 | null>(floorRoutes.l1(g, room)),
  l2Index: (g) => tryApiFetch<FloorL2Index>(floorRoutes.l2Index(g)),
  l2: (g, kind, key) => tryApiFetch<FloorL2 | null>(floorRoutes.l2(g, kind, key)),
  lore: (g) => tryApiFetch<FloorLore | null>(floorRoutes.lore(g)),
  hall: (g) => tryApiFetch<FloorHall>(floorRoutes.hall(g)),
  theme: (g) => tryApiFetch<PofTheme | null>(floorRoutes.theme(g)),
  mediaUrl: (g, path) => floorRoutes.media(g, path),
};
