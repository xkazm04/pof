/**
 * The Floor Plan v2 read routes (port seam, Director): one path per read model. The server package implements them
 * (`src/app/api/games/[gameId]/floor/**`, envelope `{ success, data }`); the client reads them through
 * `src/components/floor/data/floorSource.ts`. Names here are the contract both sides build against.
 */

const g = (gameId: string): string => `/api/games/${encodeURIComponent(gameId)}`;
const seg = (s: string): string => encodeURIComponent(s);

export const floorRoutes = {
  /** FloorL0: game meta, groups, areas with figures and honesty state, hall figures. */
  l0: (gameId: string): string => `${g(gameId)}/floor`,
  /** FloorL1: one room's collection (facets, rows with coverage, economy items, facts/lists/cards). */
  l1: (gameId: string, room: string): string => `${g(gameId)}/floor/l1/${seg(room)}`,
  /** FloorL2: one item page of a kind (questmap, character, zone, weapon, ability, spell, economy, achievement, graphics). */
  l2: (gameId: string, kind: string, key: string): string => `${g(gameId)}/floor/l2/${seg(kind)}/${seg(key)}`,
  /** FloorL2Index: which L1 rows open which L2 pages, per room. */
  l2Index: (gameId: string): string => `${g(gameId)}/floor/l2`,
  /** FloorLore, or null when no agent has written lore for the game yet. */
  lore: (gameId: string): string => `${g(gameId)}/floor/lore`,
  /** FloorHall: decisions, studio explorations, voice casting, operations, agents. */
  hall: (gameId: string): string => `${g(gameId)}/floor/hall`,
  /** PofTheme from the game repo's pof.theme.json, or null (universal theme). */
  theme: (gameId: string): string => `${g(gameId)}/floor/theme`,
  /** A game's media file (image, gif, audio, video) under the game root or Poof's per-game area; Range supported. */
  media: (gameId: string, path: string): string => `${g(gameId)}/files/media?path=${encodeURIComponent(path)}`,
} as const;
