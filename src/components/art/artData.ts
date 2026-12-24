/** The two reads of the old art rounds and the shape checks on their answers. There is no write. */
import type { ArtBoard, ArtRound } from '@/lib/games/art/artTypes';

const game = (gameId: string) => `/api/games/${encodeURIComponent(gameId)}`;

export const artUrls = {
  board: (gameId: string) => `${game(gameId)}/art`,
  round: (gameId: string, round: string) => `${game(gameId)}/art?round=${encodeURIComponent(round)}`,
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';

export function isArtBoard(v: unknown): v is ArtBoard {
  return isObj(v) && typeof v.configured === 'boolean' && Array.isArray(v.rounds) && Array.isArray(v.problems);
}
export function isArtRound(v: unknown): v is ArtRound {
  return isObj(v) && typeof v.round === 'string' && Array.isArray(v.images) && Array.isArray(v.problems);
}
