/**
 * The Art room's addresses and its one write. The token is the page's human gate (`workroom/gate.ts`), minted by the
 * same route as the decision answers' (`.../decisions/gate`); it rides in `x-voice-gate` and only a Submit click sends it.
 */
import { tryApiFetch } from '@/lib/api-utils';
import { gatedJson } from '@/components/workroom/gate';
import type { ArtBoard, ArtRound, ArtVerdictsSubmit } from '@/lib/games/art/artTypes';
import type { Result } from '@/types/result';

const game = (gameId: string) => `/api/games/${encodeURIComponent(gameId)}`;

export const artUrls = {
  board: (gameId: string) => `${game(gameId)}/art`,
  round: (gameId: string, round: string) => `${game(gameId)}/art?round=${encodeURIComponent(round)}`,
  gate: (gameId: string) => `${game(gameId)}/decisions/gate`,
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';

export function isArtBoard(v: unknown): v is ArtBoard {
  return isObj(v) && typeof v.configured === 'boolean' && Array.isArray(v.rounds) && Array.isArray(v.problems);
}
export function isArtRound(v: unknown): v is ArtRound {
  return isObj(v) && typeof v.round === 'string' && Array.isArray(v.images) && Array.isArray(v.problems);
}

/** ONE submit for one art round: only the changed keep/drop + comments. */
export function postArtVerdicts(gameId: string, body: ArtVerdictsSubmit, token: string): Promise<Result<unknown, string>> {
  return tryApiFetch<unknown>(artUrls.board(gameId), { method: 'POST', headers: gatedJson(token), body: JSON.stringify(body) });
}
