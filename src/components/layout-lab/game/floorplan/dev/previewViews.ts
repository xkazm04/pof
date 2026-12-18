/**
 * DEV ONLY (`/layout?v=cockpit&views=preview`): the views RTAI's own agent would write after following the current
 * status guide (`poof_status_guide`), drawn over the live status so the page can be judged before the agent rewrites
 * them. Every number is the game's own fact: the live views of 2026-12-18, `games/gtai/pitch.md`, `PHASE2.md`,
 * `quests/collect-call`, and the game repo (README, docs/decisions.md, evidence/gate.json, build/evidence). What no
 * file answers is an `asks` item, never a guess. Loaded by dynamic import only outside production; never stored.
 */
import type { StatusSnapshot, StatusView } from '@pof-std/contracts';
import { ship, rights } from './previewShip';
import { story, storyCast } from './previewStory';
import { look, systems } from './previewSystems';
import { tech } from './previewTech';
import { play, vision } from './previewVision';

/** Keyed by view target: the eight areas and the `story.cast` decision page. */
export const PREVIEW_VIEWS: Record<string, StatusView> = {
  vision, play, story, 'story.cast': storyCast, systems, look, tech, ship, rights,
};

/** The snapshot with the preview views laid over its live ones (a live target the preview does not write is kept). */
export function withPreviewViews(snap: StatusSnapshot): StatusSnapshot {
  return { ...snap, views: { ...snap.views, ...PREVIEW_VIEWS } };
}
