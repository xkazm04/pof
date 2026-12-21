/**
 * The Floor Plan read-model fixtures: three real games, trimmed, generated from the prototype's staged data by
 * `node scripts/floor/make-fixtures.mjs` (never edit the JSON by hand). Every file parses through the read-model
 * schemas here, so a fixture that drifts from `@/lib/floor/types` fails at first use and in the fixtures test.
 *
 * Dev and test only: the product reads the server's read models. The synthetic scale set is `./scale`.
 */
import { z } from 'zod';
import { PofThemeSchema, SurveySchema, type PofTheme, type Survey } from '@pof-std/contracts';
import {
  FloorHallSchema, FloorL0Schema, FloorL1Schema, FloorL2IndexSchema, FloorL2Schema, FloorLoreSchema,
  type FloorHall, type FloorL0, type FloorL1, type FloorL2, type FloorL2Index, type FloorLore,
} from '@/lib/floor/types';
import rtai from './rtai.json';
import castra from './castra-clausa.json';
import pof from './pof.json';
import rtaiTheme from './themes/rtai.theme.json';

export const FIXTURE_GAME_IDS = ['rtai', 'castra-clausa', 'pof'] as const;
export type FixtureGameId = (typeof FIXTURE_GAME_IDS)[number];

export const FloorFixtureSchema = z.strictObject({
  /** Where the fixture came from, in words. */
  source: z.string().min(1),
  l0: FloorL0Schema,
  l1: z.array(FloorL1Schema),
  l2: z.strictObject({ index: FloorL2IndexSchema, pages: z.array(FloorL2Schema) }),
  lore: FloorLoreSchema.optional(),
  hall: FloorHallSchema,
  survey: SurveySchema.optional(),
});

export interface FloorFixture {
  source: string;
  l0: FloorL0;
  l1: FloorL1[];
  l2: { index: FloorL2Index; pages: FloorL2[] };
  lore?: FloorLore;
  hall: FloorHall;
  survey?: Survey;
}

const RAW: Readonly<Record<FixtureGameId, unknown>> = { rtai, 'castra-clausa': castra, pof };
const parsed = new Map<FixtureGameId, FloorFixture>();

export function isFixtureGameId(id: string): id is FixtureGameId {
  return (FIXTURE_GAME_IDS as readonly string[]).includes(id);
}

/** One game's fixture, parsed (throws with the zod issues when a fixture drifted from the read models). */
export function floorFixture(gameId: FixtureGameId): FloorFixture {
  const hit = parsed.get(gameId);
  if (hit) return hit;
  const value = FloorFixtureSchema.parse(RAW[gameId]);
  parsed.set(gameId, value);
  return value;
}

/** The raw fixture, unparsed: for the schema tests that report every issue. */
export function rawFloorFixture(gameId: FixtureGameId): unknown {
  return RAW[gameId];
}

/** RTAI's own theme (`pof.theme/1`), as its `pof.theme.json` would carry it. */
export function rtaiThemeFixture(): PofTheme {
  return PofThemeSchema.parse(rtaiTheme);
}

/** The games whose repo carries a `pof.theme.json` in the fixtures; the rest use the universal theme. */
const THEMES: Partial<Record<FixtureGameId, unknown>> = { rtai: rtaiTheme };

/** A fixture game's own theme, or null for the universal one. */
export function fixtureTheme(gameId: FixtureGameId): PofTheme | null {
  const raw = THEMES[gameId];
  return raw === undefined ? null : PofThemeSchema.parse(raw);
}
