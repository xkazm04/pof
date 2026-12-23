/**
 * The way back from a page that a room of the Floor Plan opened (`/voice`, `/art`, `/sim`, `/story`). Such a page is
 * addressed `?g=<game>&from=<place>`, where `from` is a place as the Floor Plan's own address spells it.
 */
import { FLOOR_PATH, decodeAt, floorHref, type FloorAt } from './url';

export type Query = Readonly<Record<string, string | string[] | undefined>>;
export const oneOf = (v: string | string[] | undefined): string | null => (typeof v === 'string' ? v : null);

/** `from=<at>`: a room, a record or a place in the Hall; dropped when malformed. */
export function placeOf(raw: string | null): FloorAt | null {
  const at = raw ? decodeAt(raw) : null;
  return at?.ok ? at.data : null;
}

export function pageBack(gameId: string | null, from: FloorAt | null): { href: string; label: string } {
  if (!gameId) return { href: FLOOR_PATH, label: '← Floor Plan' };
  const label = from?.layer === 'hall' ? '← Back to the Hall' : from && from.layer !== 'plan' ? '← Back to the room' : '← Floor Plan';
  return { href: floorHref({ gameId, at: from ?? { layer: 'plan' } }), label };
}
