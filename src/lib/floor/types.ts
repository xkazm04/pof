/**
 * The Floor Plan v2 read models, one per layer (port WP0). Each crosses the server -> client boundary, so each is a
 * zod schema with its inferred type; the UI packages build against `@/lib/floor/fixtures` until the server exists.
 *
 *  - `FloorL0`   one game's plan: meta, groups, areas (figures + honesty state), Hall figures (`model/l0.ts`)
 *  - `FloorL1`   one room's collection: facets, rows with coverage, kind hint, facts/lists/cards, economy (`model/l1.ts`)
 *  - `FloorL2`   one record's page: questmap, character, zone/arena (+ survey), weapon/ability/spell, economy,
 *                achievement, graphics (`model/l2.ts`)
 *  - `FloorLore` the story world's coverage: the `pof.lore/1` contract itself (`@pof-std/contracts`)
 *  - `FloorHall` decisions, explorations, voice casting, operations, agents (`model/hall.ts`)
 *
 * Absent-value convention: an unknown or unmeasured value is an omitted key, never `0` and never `null`.
 * States are words from the sources; `@/lib/floor/states` maps each to its glyph, word and token role.
 */
import { LoreSchema, type Lore } from '@pof-std/contracts';

export * from './model/shared';
export * from './model/l0';
export * from './model/l1';
export * from './model/l2';
export * from './model/hall';

export const FloorLoreSchema = LoreSchema;
export type FloorLore = Lore;
