/**
 * Server-only: the Studio's pictures per decision (`pof.studio-media/1`), served at `GET /studio/media`. Since the
 * old Floor Plan retired (2026-12-21) no page reads it: the Hall reads its own read model (`lib/floor/read/hall`). For every dimension with an exploration: the picked variant (when the exploration is `picked`) and the
 * newest round's variants (when it is still `exploring`), each with a ready file URL for its first image (`thumb`) or
 * its spike entry (`entry`). Absent values: optional keys are omitted, never null.
 *
 * WIRE CONTRACT (spark decide-to-floor-plan, WP1 produces, WP2 consumes).
 *
 * Per dimension the NEWEST exploration that is not parked speaks (a parked one is set aside; an older pick under a
 * newer exploring round is history). Blind rounds: a `MediaItem` never carries who made a variant, so nothing to hide.
 * File URLs use the page's own encoding (`./urls.ts`, shared with `decideUrls.file`).
 */
import { listExplorations } from './studio';
import type { Exploration, Variant } from './types';
import { studioFileUrl } from './urls';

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
  /** Set when several options were kept: all of them, `picked` being the first. */
  kept?: (MediaItem & { round: number })[];
  /** The newest round, present only while exploring. */
  current?: { roundId: string; n: number; variants: MediaItem[] };
}

export interface StudioMedia {
  format: typeof STUDIO_MEDIA_FORMAT;
  gameId: string;
  dimensions: Record<string, DimensionMedia>;
}

const IMAGE_FILE = /\.(png|jpe?g|webp|gif)$/i;
const HTML_FILE = /\.html?$/i;

/** One variant as the hall shows it: first image as `thumb`, a spike's first html as `entry`. */
export function mediaItem(gameId: string, explorationId: string, roundId: string, v: Variant): MediaItem {
  const files = v.files ?? [];
  const image = files.find((f) => IMAGE_FILE.test(f));
  const html = v.kind === 'spike' ? files.find((f) => HTML_FILE.test(f)) : undefined;
  return {
    variantId: v.id, label: v.label, kind: v.kind, summary: v.summary,
    ...(image ? { thumb: studioFileUrl(gameId, explorationId, roundId, image) } : {}),
    ...(html ? { entry: studioFileUrl(gameId, explorationId, roundId, html) } : {}),
    ...(v.recommended ? { recommended: true as const } : {}),
  };
}

/** One exploration's media: the pick (picked) or the newest round (exploring); null for a parked one. */
export function dimensionMedia(gameId: string, ex: Exploration): DimensionMedia | null {
  if (ex.state === 'picked') {
    const ids = ex.pickedVariantIds ?? (ex.pickedVariantId ? [ex.pickedVariantId] : []);
    const items = ex.rounds.flatMap((r) => r.variants.filter((x) => ids.includes(x.id)).map((v) => ({ ...mediaItem(gameId, ex.id, r.id, v), round: r.n })));
    const picked = items.find((i) => i.variantId === ex.pickedVariantId);
    return { explorationId: ex.id, state: 'picked', ...(picked ? { picked } : {}), ...(items.length > 1 ? { kept: items } : {}) };
  }
  if (ex.state !== 'exploring') return null;
  const newest = ex.rounds.reduce<Exploration['rounds'][number] | undefined>((a, r) => (!a || r.n > a.n ? r : a), undefined);
  return {
    explorationId: ex.id, state: 'exploring',
    ...(newest ? { current: { roundId: newest.id, n: newest.n, variants: newest.variants.map((v) => mediaItem(gameId, ex.id, newest.id, v)) } } : {}),
  };
}

/** Pure: the media of a game's explorations (newest first, as `listExplorations` answers). */
export function mediaOf(gameId: string, explorations: readonly Exploration[]): StudioMedia {
  const dimensions: Record<string, DimensionMedia> = {};
  for (const ex of explorations) {
    if (ex.dimension in dimensions || ex.state === 'parked') continue;
    const m = dimensionMedia(gameId, ex);
    if (m) dimensions[ex.dimension] = m;
  }
  return { format: STUDIO_MEDIA_FORMAT, gameId, dimensions };
}

/** The game's Studio media, read from its explorations (lands finished council runs first, like every list). */
export function studioMedia(gameId: string): StudioMedia {
  return mediaOf(gameId, listExplorations(gameId));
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
