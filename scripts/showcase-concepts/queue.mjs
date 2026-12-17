#!/usr/bin/env node
/**
 * showcase-concepts step 2: build the codex-draw queue, one GAMEPLAY SCREENSHOT per concept (screens.mjs + looks.mjs).
 * The concept's own artDirection/imagePrompt are not used: they describe illustration media and cannot be matched in-engine.
 *   node scripts/showcase-concepts/queue.mjs --out <dir> [--only slug,slug] [--file queue.json]
 * Images land in <out>/img/<genre>--<slug>.png. Exits 1 when a concept has no screen or names an unknown look.
 */
import fs from 'node:fs';
import path from 'node:path';
import { LOOKS } from './looks.mjs';
import { SCREENS } from './screens.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = path.resolve(opt('out', 'showcase-out'));
const only = opt('only') ? opt('only').split(',') : null;
const dir = path.join(out, 'concepts');

const prompt = (c, s) => `The image is a raw, unedited GAMEPLAY SCREENSHOT captured from a running build of a small indie video game: exactly what the player sees on the monitor during an ordinary moment of play. It is not concept art, key art, a poster, a book illustration or a painting.

RENDERING (the whole frame, no exceptions): ${LOOKS[s.look].render}.
CAMERA: ${s.cam}. This is the fixed gameplay camera, not a cinematic angle. No dramatic foreshortening, no hero pose, nothing breaking the frame.
ON SCREEN: ${s.shot}.
HUD: ${s.hud}. The HUD is a flat screen-space overlay with aligned panels, simple icons and one clean sans-serif or pixel font. Write only the words and numbers quoted here, spelled exactly; add no other text.
COLOURS: mainly ${c.palette.join(', ')}.

ASSET HONESTY: everything must look built by a team of three in three months. Reuse the same few models or tiles many times, leave plain empty areas of ground, use simple idle or mid-walk poses, simple particle effects and simple faces. Keep characters at true gameplay size.
NEVER: brush strokes, paint texture, paper grain, ink hatching, engraving, film grain, ornate micro-detail, unique hand-drawn detail on every object, painterly lighting, a logo, a watermark, a border, a monitor or a window frame around the screen.
Pass all of these constraints to the image tool unchanged; do not embellish them.`;

const q = [];
const problems = [];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const c of j.concepts) {
    const s = SCREENS[c.slug];
    if (!s || !LOOKS[s.look]) { problems.push(`${j.genre}/${c.slug}: ${s ? `unknown look ${s.look}` : 'no screen'}`); continue; }
    if (only && !only.includes(c.slug)) continue;
    q.push({ name: `${j.genre}--${c.slug}`, prompt: prompt(c, s) });
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
const file = path.join(out, opt('file', 'queue.json'));
fs.writeFileSync(file, JSON.stringify(q, null, 1));
console.log(q.length, 'queued ->', file);
