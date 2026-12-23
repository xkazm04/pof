/**
 * Where the showcase builders work: REPO is this checkout, SHOWCASE the folder of games, runs and reports. SHOWCASE is
 * POOF_SHOWCASE_ROOT when set, else `poof-showcase` beside the checkout. Forward slashes, so both can go into a URL,
 * an ffmpeg list or a command line.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const slash = (p) => p.replace(/\\/g, '/');
export const REPO = slash(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
export const SHOWCASE = slash(path.resolve(process.env.POOF_SHOWCASE_ROOT || path.join(REPO, '..', 'poof-showcase')));

/** Tell a kit copied to `dir` where this checkout is: its tools take Playwright and the storage rule from there. */
export function writeKitHome(dir) {
  fs.writeFileSync(path.join(dir, 'tools', 'poof.json'), `${JSON.stringify({ repo: REPO }, null, 1)}\n`);
}
