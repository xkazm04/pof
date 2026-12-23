'use client';

/**
 * The Cockpit's reads and writes (spark game-cockpit, 2026-12-13). Every URL is relative and every read goes
 * through `tryApiFetch` (the `{ success, data | error }` envelope). Reads happen on mount and on demand
 * (`reread` — a Retry, or after a submit); nothing here polls, so there is no timer to suspend. The effect is
 * still `useSuspendableEffect`, so a hidden lab does not start a read.
 *
 * Wire shapes are the committed contract (`@/lib/games/nights/nightTypes`, `art/artTypes`, `whereTypes`);
 * each read is shape-checked before it reaches a view, and a wrong shape is an error that names itself.
 */
import { tryApiFetch } from '@/lib/api-utils';
import type { Result } from '@/types/result';
import type { WhereItStands } from '@/lib/games/whereTypes';
import type { NightPage, NightVerdictsSubmit, NightsList } from '@/lib/games/nights/nightTypes';
import { gatedJson } from '@/components/workroom/gate';

export { useApiRead, type ApiRead } from '@/components/workroom/apiRead';
export type { GateState } from '@/components/workroom/gate';

const game = (gameId: string) => `/api/games/${encodeURIComponent(gameId)}`;

export const cockpitUrls = {
  where: (gameId: string) => `${game(gameId)}/where`,
  nights: (gameId: string) => `${game(gameId)}/nights`,
  night: (gameId: string, night: string) => `${game(gameId)}/nights/${encodeURIComponent(night)}`,
  nightVerdicts: (gameId: string, night: string) => `${game(gameId)}/nights/${encodeURIComponent(night)}/verdicts`,
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';

export function isWhere(v: unknown): v is WhereItStands {
  return isObj(v) && typeof v.gameId === 'string' && Array.isArray(v.problems);
}
export function isNightsList(v: unknown): v is NightsList {
  return isObj(v) && typeof v.configured === 'boolean' && Array.isArray(v.nights);
}
export function isNightPage(v: unknown): v is NightPage {
  return isObj(v) && typeof v.night === 'string' && Array.isArray(v.lanes) && Array.isArray(v.sharedCalls)
    && Array.isArray(v.howToPlay) && Array.isArray(v.problems);
}

/** ONE submit for the whole night: only the changed or new answers, with the page's human-gate token. Called only from a Submit click. */
export function postNightVerdicts(gameId: string, night: string, body: NightVerdictsSubmit, token: string): Promise<Result<unknown, string>> {
  return tryApiFetch<unknown>(cockpitUrls.nightVerdicts(gameId, night), { method: 'POST', headers: gatedJson(token), body: JSON.stringify(body) });
}
