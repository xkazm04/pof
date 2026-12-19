// After `next build`: the static export copies public/ into out/, so the ~700 MB of showcase builds in
// public/play/ (git-ignored, local only) would ship. They are not hosted yet (owner decision 2026-12-19),
// so drop out/play/ unless SHOWCASE_PLAY=1. The page itself offers no Play then (src/shelf/showcase/playable.ts).
import fs from 'node:fs';
import path from 'node:path';

const out = path.join(process.cwd(), 'out', 'play');
if (process.env.SHOWCASE_PLAY === '1') {
  console.log('strip-play: SHOWCASE_PLAY=1, keeping out/play/');
} else if (fs.existsSync(out)) {
  fs.rmSync(out, { recursive: true, force: true });
  console.log('strip-play: removed out/play/ (the showcase builds are not hosted; set SHOWCASE_PLAY=1 to keep them)');
}
