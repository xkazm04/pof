/**
 * The Decision Studio's URLs that both sides build: the page (`src/components/decide/api.ts` `decideUrls`) and the
 * server (`media.ts` file URLs, the handoff's `floorPlanUrl`). Pure, client-safe: one encoding, so a URL the server
 * hands out is byte-for-byte the one the page would build.
 */

const gameBase = (gameId: string) => `/api/games/${encodeURIComponent(gameId)}`;

/** A round's file (`<explorationId>/<roundId>/<file...>`), each segment encoded, `/` kept. */
export function studioFileUrl(gameId: string, explorationId: string, roundId: string, file: string): string {
  return `${gameBase(gameId)}/studio/file/${[explorationId, roundId, ...file.split('/')].map(encodeURIComponent).join('/')}`;
}

/** The game's Floor Plan (the lab's cockpit view). */
export function floorPlanUrl(gameId: string): string {
  return `/layout?v=cockpit&g=${encodeURIComponent(gameId)}`;
}
