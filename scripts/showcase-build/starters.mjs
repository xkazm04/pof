#!/usr/bin/env node
/**
 * Build the 16 Poof genre starters with Codex lanes (spark marketplace-agent-bridge, WP-D).
 *   node scripts/showcase-build/starters.mjs [--root <poof-showcase>/starters] [--hours 2] [--parallel 8]
 *        [--only racing,horror] [--prep-only] [--yes]
 * It starts agents: without --yes it only says what it would start (scripts/consent.mjs). --prep-only starts none.
 * Prep per genre (idempotent): <root>/<genre>/ with poof/ (a light copy of THIS repo's HEAD: sparse standard +
 * docs/knowledge, npm install in standard/), game/ (empty git repo the lane fills), tools/ (shot, check, slots),
 * BRIEF.md and AGENTS.md (the filled brief). Then lane.mjs runs each genre for --hours, --parallel at a time.
 * Status: <root>/status.json; exit 1 when a lane ended with an error. The Director reviews and imports finished starters into standard/starters/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cloneFolders } from './clone.mjs';
import { SHOWCASE, writeKitHome } from './roots.mjs';
import { writeMarker } from '../storage/scratch.mjs';
import { needYes } from '../consent.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const KIT = path.join(HERE, 'starter-kit');
const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : d; };
const root = path.resolve(opt('root', path.join(SHOWCASE, 'starters')));
const hours = Number(opt('hours', 2)); const parallel = Number(opt('parallel', 8));
const only = opt('only') ? opt('only').split(',') : null;
const index = JSON.parse(fs.readFileSync(path.join(REPO, 'standard', 'starters', 'index.json'), 'utf8'));
const starters = index.starters.filter((s) => !only || only.includes(s.genre));

const K = (f) => `  - \`poof/docs/knowledge/${f}\``;
const KNOW = {
  'visual-novel': ['genres/decision-hero-story.md', 'mechanics/narrative-choice.md'],
  'tabletop-rpg': ['genres/mm-dnd-rpg.md', 'mechanics/crpg-party.md', 'mechanics/narrative-choice.md'],
  'story-rpg': ['genres/decision-hero-story.md', 'mechanics/narrative-choice.md', 'mechanics/crpg-party.md'],
  strategy: ['genres/browser-strategy.md', 'mechanics/strategy-4x.md', 'mechanics/narrative-choice.md'],
  'dating-sim': ['genres/decision-hero-story.md', 'mechanics/narrative-choice.md'],
  detective: ['genres/decision-hero-story.md', 'mechanics/narrative-choice.md', 'mechanics/adventure-immersive.md'],
  horror: ['mechanics/adventure-immersive.md', 'mechanics/narrative-choice.md'],
  survival: ['mechanics/adventure-immersive.md', 'mechanics/strategy-4x.md', 'mechanics/narrative-choice.md'],
  crpg: ['genres/crpg-fallout.md', 'mechanics/crpg-party.md'],
  jrpg: ['genres/jrpg.md', 'mechanics/jrpg.md'],
  shooter: ['genres/mech-shooter.md', 'mechanics/shooter-action.md'],
  tactics: ['genres/hex-tbs.md', 'genres/battle-chess.md', 'mechanics/tactics-cards.md'],
  mech: ['genres/mech-shooter.md', 'mechanics/shooter-action.md'],
  platformer: ['mechanics/fundamentals.md', 'mechanics/arpg-soulslike.md'],
  racing: ['genres/wasteland-racing.md', 'mechanics/racing-vehicular.md'],
  roguelite: ['genres/browser-arpg.md', 'mechanics/arpg-soulslike.md'],
};
const ENGINE = {
  'decision-story': 'This is a decision-story starter: keep the story in `@pof-std/story-engine` (read its `game.schema.ts`, `gamePlay.ts` and tests, and `poof/standard/knowhow/frameworks/decision-story/framework.json` for the pillars and rules), and render the screens in the page with your own TypeScript, CSS and pictures. It is still an engine game folder served by the light player.',
  'web-action': 'This is a web-action starter: draw through `@pof-std/engine-render` + `@pof-std/engine-pixi`, read input with `@pof-std/engine-input`; see `poof/standard/knowhow/frameworks/web-action/framework.json` for the pillars and rules.',
};

const sh = (cmd, args, cwd) => { const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', shell: process.platform === 'win32' }); if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed in ${cwd}:\n${r.stderr || r.stdout}`); return r.stdout; };
const status = {}; const statusFile = path.join(root, 'status.json');
const save = () => fs.writeFileSync(statusFile, JSON.stringify(status, null, 2));

function prep(s, i) {
  const dir = path.join(root, s.genre); fs.mkdirSync(dir, { recursive: true });
  const poof = path.join(dir, 'poof');
  if (!fs.existsSync(path.join(poof, 'standard', 'node_modules'))) {
    fs.rmSync(poof, { recursive: true, force: true });
    cloneFolders(REPO, poof, ['standard', 'docs/knowledge']);
    sh('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], path.join(poof, 'standard'));
  }
  const game = path.join(dir, 'game');
  if (!fs.existsSync(path.join(game, '.git'))) { fs.mkdirSync(game, { recursive: true }); sh('git', ['init', '-q'], game); }
  fs.cpSync(path.join(KIT, 'tools'), path.join(dir, 'tools'), { recursive: true });
  writeKitHome(dir);
  const brief = fs.readFileSync(path.join(KIT, 'BRIEF.md'), 'utf8')
    .replaceAll('{{title}}', s.title).replaceAll('{{genre}}', s.genre).replaceAll('{{framework}}', s.framework)
    .replaceAll('{{pitch}}', s.pitch).replaceAll('{{port}}', String(4600 + i))
    .replaceAll('{{engineNote}}', ENGINE[s.framework]).replaceAll('{{knowledge}}', [...(KNOW[s.genre] ?? []), 'mechanics/fundamentals.md'].map(K).join('\n'));
  fs.writeFileSync(path.join(dir, 'BRIEF.md'), brief); fs.writeFileSync(path.join(dir, 'AGENTS.md'), brief);
  return dir;
}

function run(s, dir) {
  return new Promise((resolve) => {
    const log = fs.openSync(path.join(dir, 'lane-runner.log'), 'a');
    const p = spawn(process.execPath, [path.join(HERE, 'lane.mjs'), '--cwd', dir, '--brief', path.join(dir, 'BRIEF.md'), '--hours', String(hours),
      '--yes', '--tag', 'starter', '--deliver', 'game/README.md', '--continue', path.join(KIT, 'continue.md'), '--finish', path.join(KIT, 'finish.md')],
    { cwd: dir, stdio: ['ignore', log, log], windowsHide: true });
    status[s.genre] = { state: 'running', pid: p.pid, started: new Date().toISOString() }; save();
    p.on('close', (code) => { status[s.genre] = { ...status[s.genre], state: code === 0 ? 'done' : 'failed', code, ended: new Date().toISOString() }; save(); resolve(); });
  });
}

if (!a.includes('--prep-only') && starters.length) needYes('scripts/showcase-build/starters.mjs', [
  `start ${starters.length} Codex agents (gpt-6.3-astra, xhigh), ${Math.min(parallel, starters.length)} at a time, one for each genre`,
  `keep each working for ${hours} hours, about ${Math.ceil(starters.length / Math.max(1, parallel)) * hours} hours in all`,
  'use the weekly allowance of the Codex login',
  'first copy this repository and install packages for each genre (--prep-only does only that)',
]);
fs.mkdirSync(root, { recursive: true });
// Storage rule: lane workspaces are scratch; the shipped starters live in standard/starters/. sweep.mjs ages this out.
writeMarker(root, { owner: 'poof', purpose: 'starter build lanes (shipped copies in standard/starters)', ttlDays: 14, createdBy: 'scripts/showcase-build/starters.mjs' });
const dirs = starters.map((s) => { const i = index.starters.indexOf(s); console.log(`prep ${s.genre}`); const d = prep(s, i); status[s.genre] = { state: 'prepared' }; save(); return d; });
if (a.includes('--prep-only')) process.exit(0);
const queue = starters.map((s, k) => [s, dirs[k]]);
await Promise.all(Array.from({ length: Math.min(parallel, queue.length) }, async () => { while (queue.length) { const [s, d] = queue.shift(); console.log(`lane ${s.genre} start`); await run(s, d); console.log(`lane ${s.genre} done`); } }));
const failed = Object.keys(status).filter((g) => status[g].state === 'failed');
console.log(failed.length ? `lanes ended with an error: ${failed.join(', ')}` : 'all lanes done');
if (failed.length) process.exitCode = 1;
