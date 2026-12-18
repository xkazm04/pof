// Which showcase games have a playable build in this checkout. Build time only (server component): the
// builds live in public/play/<id>/, which is git-ignored, so a fresh clone has none and the page shows
// each game's clip with a note instead of Play.
import fs from 'node:fs';
import path from 'node:path';

/** The ids (in the given order) whose `<publicDir>/play/<id>/index.html` exists. */
export function playableIds(ids: readonly string[], publicDir: string = path.join(process.cwd(), 'public')): string[] {
  return ids.filter((id) => fs.existsSync(path.join(publicDir, 'play', id, 'index.html')));
}
