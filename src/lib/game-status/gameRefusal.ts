/**
 * Server-only: the refusal of a game id Poof does not know, so a mistyped id never reads as a game with nothing in it.
 * A registered game whose folder or manifest is broken is known: it is not refused here.
 */
import { listRegisteredRows, getRegisteredGamesDb } from '@/lib/games/registered/registeredDb';
import { registeredRootOf } from '@/lib/games/registered/registeredGames';
import { builtInGame } from '@/lib/games/registry';
import { BUILT_IN_GAME_IDS } from '@/lib/games/types';

/** Edits (insert, delete, replace, swap) from `a` to `b`. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** The known id the caller may have meant: the same letters without dashes, or at most two edits away. */
export function closeGameId(id: string, known: readonly string[]): string | undefined {
  const bare = (s: string) => s.replace(/-/g, '');
  const near = known.map((k) => ({ k, d: bare(k) === bare(id) ? 0 : distance(id, k) }))
    .filter((x) => x.d <= 2 && x.d < Math.min(id.length, x.k.length) - 1)
    .sort((a, b) => a.d - b.d || a.k.localeCompare(b.k));
  return near[0]?.k;
}

/** Why this id is refused, or null when Poof knows the game. */
export function unknownGame(gameId: string): string | null {
  if (builtInGame(gameId) || registeredRootOf(gameId) !== null) return null;
  const close = closeGameId(gameId, [...BUILT_IN_GAME_IDS, ...listRegisteredRows(getRegisteredGamesDb()).map((r) => r.id)]);
  return `"${gameId}" is not a registered game.${close ? ` Did you mean "${close}"?` : ''} Register a game folder with poof_game_register { root }.`;
}

/** Why a route cannot serve a game that did not resolve: unknown (404) and known but not readable (409) are different answers. */
export function unreadableGameRefusal(gameId: string, problem: string): { error: string; status: 404 | 409 } {
  const unknown = unknownGame(gameId);
  if (unknown) return { error: `Unknown game: ${unknown}`, status: 404 };
  return {
    status: 409,
    error: `"${gameId}" is registered, but Poof cannot read its folder: ${problem.replace(/\.$/, '')}. Nothing is lost: its decisions, records and proofs are kept in Poof under this id, so keep the id. `
      + 'If the game was moved, ask the owner to open Poof at this game and give the new folder.',
  };
}

