// After `next build`: the static export copies public/ into the export folder, so the ~700 MB of showcase builds in
// public/play/ (git-ignored, local only) would ship. They are not hosted yet (owner decision 2026-12-19),
// so drop <export>/play/ unless SHOWCASE_PLAY=1. The page itself offers no Play then (src/shelf/showcase/playable.ts).
//
// Usage (from apps/marketplace, after `next build`):  node scripts/strip-play.mjs [exportDir]
// exportDir defaults to $POOF_MARKET_DIST_DIR, else `out`, the same rule as scripts/flatten-segments.mjs.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? process.env.POOF_MARKET_DIST_DIR ?? 'out');
const play = path.join(root, 'play');
if (!fs.existsSync(root)) {
  process.stderr.write(`strip-play: no export directory at ${root}\n`);
  process.exit(1);
}
if (process.env.SHOWCASE_PLAY === '1') {
  console.log(`strip-play: SHOWCASE_PLAY=1, keeping ${play}`);
} else if (fs.existsSync(play)) {
  fs.rmSync(play, { recursive: true, force: true });
  console.log(`strip-play: removed ${play} (the showcase builds are not hosted; set SHOWCASE_PLAY=1 to keep them)`);
}
