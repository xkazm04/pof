/**
 * DEV ONLY: the small helpers the preview views share (see `previewViews.ts`). One stamp for every preview view: written
 * by the game's agent at one instant, as the agent would after following the current status guide.
 */
import type { StatusView, ViewBlock } from '@pof-std/contracts';

export const PREVIEW_BY = 'Claude Code';
export const PREVIEW_AT = '2026-12-18T15:00:00.000Z';

/** A view as the agent writes it: a room (area targets only) and a hall. */
export function view(room: ViewBlock[] | undefined, hall: ViewBlock[]): StatusView {
  return { ...(room ? { room } : {}), hall, by: PREVIEW_BY, updatedAt: PREVIEW_AT };
}

/** An imported asset of the game (its id is its repo-relative path). */
export const asset = (id: string) => ({ asset: id });

/** A HUD portrait asset by file name. */
export const portrait = (name: string) => asset(`project/features/hud/art/portraits/${name}.png`);
