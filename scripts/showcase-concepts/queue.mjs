#!/usr/bin/env node
/**
 * showcase-concepts step 2: build the codex-draw queue, one GAMEPLAY SCREENSHOT per concept (screens.mjs + looks.mjs).
 * The concept's own artDirection/imagePrompt are not used: they describe illustration media and cannot be matched in-engine.
 *   node scripts/showcase-concepts/queue.mjs --out <dir> [--only slug,slug] [--file queue.json]
 * Images land in <out>/img/<genre>--<slug>.png. Exits 1 when a selected concept has no screen or names an unknown look.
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

const prompt = (c, s) => {
  const l = LOOKS[s.look];
  return `A direct 16:9 capture of a finished, modern commercial video game during ordinary live gameplay, running in real time on a current PC at high settings, exactly as the player sees it on the monitor. The graphics are modern, attractive and polished.

CAMERA: ${s.cam}. This is the working gameplay camera: level, readable, no promotional angle.
MOMENT: ${s.shot}.
SCENE ART DIRECTION: ${s.art}.
RENDERING: ${l.render}.
LIGHT: ${l.light}. Light behaves consistently: cast shadows share one direction, feet and wheels have contact shadows, shadows hold reflected colour, glowing effects light the surfaces around them.
MATERIALS: ${l.materials}. Every material reacts to light differently.
QUALITY CEILING: ${l.ceiling}.
DETAIL AT THREE SCALES: strong large silhouettes; then structural parts such as roof courses, armour plates, frames and joints; then seams, fasteners, wear and edge highlights. Curved and bevelled forms, purposeful set dressing grouped in clusters with calmer areas between them, ground that shows use. Characters and interactive objects stand out clearly from the scenery.
COLOUR GRADING leans on these hues with natural variation: ${c.palette.join(', ')}.
HUD: ${s.hud}. A finished commercial HUD: one refined type family, thin dividers, small high-resolution icons, subtle translucent backing, precise alignment, one accent colour; it stays at the edges and covers little of the frame. Write only the words and numbers quoted here, spelled exactly, and no other text.

It is a real-time game frame, so no brush strokes, no paper or canvas texture over the picture, no ink hatching, no book illustration, no poster composition, no hero pose facing the viewer, no heavy depth of field, no lens flare, no film grain.
It is also a high-end frame, so no low-poly facets, no flat unshaded colours, no cone trees or box buildings, no plastic toy look, no pixel art, no chibi proportions, no bare untextured ground, no prototype-style grey HUD boxes.
No logo, watermark, border, monitor or window frame. Pass all of these constraints to the image tool unchanged.`;
};

const q = [];
const problems = [];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const c of j.concepts) {
    if (only && !only.includes(c.slug)) continue;
    const s = SCREENS[c.slug];
    if (!s || !LOOKS[s.look]) { problems.push(`${j.genre}/${c.slug}: ${s ? `unknown look ${s.look}` : 'no screen'}`); continue; }
    q.push({ name: `${j.genre}--${c.slug}`, prompt: prompt(c, s) });
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
const file = path.join(out, opt('file', 'queue.json'));
fs.writeFileSync(file, JSON.stringify(q, null, 1));
console.log(q.length, 'queued ->', file);
