/**
 * Server-only: the Studio's pictures per decision (`pof.studio-media/1`), for surfaces outside /decide (the Floor
 * Plan hall). For every dimension with an exploration: the picked variant (when the exploration is `picked`) and the
 * newest round's variants (when it is still `exploring`), each with a ready file URL for its first image (`thumb`) or
 * its spike entry (`entry`). Absent values: optional keys are omitted, never null.
 *
 * WIRE CONTRACT (spark decide-to-floor-plan, WP1 produces, WP2 consumes). The body below is a stub until WP1.
 */
export const STUDIO_MEDIA_FORMAT = 'pof.studio-media/1' as const;

export interface MediaItem {
  variantId: string;
  /** A, B, ... within its round. */
  label: string;
  kind: 'text' | 'image' | 'spike';
  summary: string;
  /** File URL (`/api/games/<id>/studio/file/<ex>/<round>/<file>`) of the variant's first image file. */
  thumb?: string;
  /** File URL of a spike's entry html. */
  entry?: string;
  recommended?: true;
}

export interface DimensionMedia {
  explorationId: string;
  state: 'exploring' | 'picked';
  /** Round number of the pick (picked) is inside `picked`'s round; `picked` is present only when state is picked. */
  picked?: MediaItem & { round: number };
  /** The newest round, present only while exploring. */
  current?: { roundId: string; n: number; variants: MediaItem[] };
}

export interface StudioMedia {
  format: typeof STUDIO_MEDIA_FORMAT;
  gameId: string;
  dimensions: Record<string, DimensionMedia>;
}

/** Stub: WP1 fills it from listExplorations. */
export function studioMedia(gameId: string): StudioMedia {
  return { format: STUDIO_MEDIA_FORMAT, gameId, dimensions: {} };
}

/** `POST /studio/handoff` answer. */
export interface HandoffResult {
  floorPlanUrl: string;
  phase: string;
  workId?: string;
  requestId?: string;
  /** True when the game had already been handed off: nothing new was written. */
  already?: true;
}
