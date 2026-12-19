// Which showcase games have a playable build in this checkout. Build time only (server component): the
// builds live in public/play/<id>/, which is git-ignored, so a fresh clone has none and the page shows
// each game's clip with a note instead of Play.
// Owner decision 2026-12-19: the builds are not hosted yet. A production build offers no Play (and
// scripts/strip-play.mjs drops out/play/) unless SHOWCASE_PLAY=1; `next dev` keeps Play for local review.
import fs from 'node:fs';
import path from 'node:path';

/** True when Play may be offered: under `next dev` and tests, or in a build made with SHOWCASE_PLAY=1. */
export function playEnabled(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return env.NODE_ENV !== 'production' || env.SHOWCASE_PLAY === '1';
}

/** The ids (in the given order) whose `<publicDir>/play/<id>/index.html` exists; none when Play is off. */
export function playableIds(ids: readonly string[], publicDir: string = path.join(process.cwd(), 'public'), enabled: boolean = playEnabled()): string[] {
  if (!enabled) return [];
  return ids.filter((id) => fs.existsSync(path.join(publicDir, 'play', id, 'index.html')));
}
