/**
 * The Decision Studio's URLs that both sides build: the server (`media.ts` file URLs, the handoff's `floorPlanUrl`)
 * and the Floor Plan's Hall, which is where the owner answers a decision since `/decide` was deleted (owner decision
 * 2, 2026-12-21). Pure, client-safe: one encoding, so a URL the server hands out is byte-for-byte the one the page
 * builds. Floor Plan URLs come from the Floor Plan's one encoder (`floorHref`, `src/lib/floor/url.ts`).
 */
import { floorHref } from '@/lib/floor/url';

const gameBase = (gameId: string) => `/api/games/${encodeURIComponent(gameId)}`;

/** A round's file (`<explorationId>/<roundId>/<file...>`), each segment encoded, `/` kept. */
export function studioFileUrl(gameId: string, explorationId: string, roundId: string, file: string): string {
  return `${gameBase(gameId)}/studio/file/${[explorationId, roundId, ...file.split('/')].map(encodeURIComponent).join('/')}`;
}

/** The game's Floor Plan (the lab's cockpit view). */
export function floorPlanUrl(gameId: string): string {
  return floorHref({ gameId, at: { layer: 'plan' } });
}

/**
 * The Hall: opened on one decision (`<gameId>:<dimension>`, the Hall's decision id) when `dimension` is given, else
 * on its queue. This is the address the owner answers a decision at (it replaced `/decide?g=<id>&d=<dimension>`).
 */
export function hallUrl(gameId: string, dimension?: string): string {
  return floorHref({ gameId, at: { layer: 'hall', ...(dimension ? { item: { kind: 'decision' as const, id: `${gameId}:${dimension}` } } : {}) } });
}
