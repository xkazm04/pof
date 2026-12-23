#!/usr/bin/env node
/** Create one game folder per lane from the kit, the approved concept, its target frame and the mined genre playbook. Skips folders that exist. */
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { LANES } from './lanes.mjs'; import { REPO as pof, SHOWCASE, writeKitHome } from './roots.mjs'; import { LOOKS } from '../showcase-concepts/looks.mjs'; import { SCREENS } from '../showcase-concepts/screens.mjs';
const root = `${SHOWCASE}/games`; const src = `${pof}/.contest/work/showcase-concepts`;
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
for (const l of LANES) {
  const dir = path.join(root, l.id); if (fs.existsSync(dir)) { console.log('exists', l.id); continue; }
  const c = JSON.parse(fs.readFileSync(`${src}/concepts/${l.id}.json`, 'utf8')).concepts.find((x) => x.slug === l.slug); const s = SCREENS[l.slug]; const k = LOOKS[s.look];
  fs.cpSync(path.join(here, 'kit'), dir, { recursive: true }); writeKitHome(dir); fs.copyFileSync(`${src}/img/${l.id}--${l.slug}.png`, path.join(dir, 'TARGET.png')); fs.copyFileSync(`${pof}/docs/knowledge/genres/${l.id}.md`, path.join(dir, 'PLAYBOOK.md'));
  fs.writeFileSync(path.join(dir, 'CONCEPT.md'), `# ${c.title}\n\n> ${c.tagline}\n\nGenre lane: ${l.id}. Your port: ${l.port}.\n\n## Concept (owner verdict: Build)\n${c.pitch}\n\n- Loop: ${c.coreLoop}\n- Twist: ${c.twist}\n- Palette: ${c.palette.join(', ')}\n\n## Slice to build now\n${l.slice}\n\nMinimum bar: at least 10 seconds of real, interactive play. Aim for 1 to 3 minutes.\n\n## Approved look (TARGET.png)\n- Camera: ${s.cam}\n- Moment: ${s.shot}\n- Scene: ${s.art}\n- HUD: ${s.hud}\n- Rendering: ${k.render}\n- Light: ${k.light}\n- Materials: ${k.materials}\n\nPLAYBOOK.md holds field notes mined from recent games of this genre; use its rules for systems and pitfalls.\n`);
  fs.writeFileSync(path.join(dir, 'STATE.md'), '# State\n\nNothing built yet.\n'); fs.writeFileSync(path.join(dir, 'ASSETS.md'), '# Assets\n\n| file | source | licence |\n|---|---|---|\n');
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' }); git('init', '-q'); git('add', '.'); git('commit', '-q', '-m', 'kit and brief'); console.log('ready', l.id, l.port);
}
