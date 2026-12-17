#!/usr/bin/env node
/** showcase-concepts step 2: turn concepts/*.json into the codex-draw queue (one 16:9 key art per concept).
 *  node scripts/showcase-concepts/queue.mjs --out <dir>   ->  <out>/queue.json   (images land in <out>/img/<genre>--<slug>.png) */
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
const i = args.indexOf('--out');
const out = path.resolve(i >= 0 ? args[i + 1] : 'showcase-out');
const dir = path.join(out, 'concepts');
const q = [];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const c of j.concepts) {
    q.push({ name: `${j.genre}--${c.slug}`, prompt: `${c.imagePrompt} Art direction: ${c.artDirection}. Colour palette: ${c.palette.join(', ')}. No text, no logos, no watermark, no UI words.` });
  }
}
fs.writeFileSync(path.join(out, 'queue.json'), JSON.stringify(q, null, 1));
console.log(q.length, 'queued ->', path.join(out, 'queue.json'));
