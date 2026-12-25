#!/usr/bin/env node
/**
 * showcase-concepts step 1: ask Codex (default model, gpt-6.3-astra) for 5 distinct game concepts per genre.
 *   node scripts/showcase-concepts/concepts.mjs --out <dir> [--only id,id] [--workers 3] --yes
 * It starts agents: without --yes it only says what it would start (scripts/consent.mjs).
 * Writes <out>/concepts/<genre>.json (validated against concept.schema.json by codex --output-schema).
 * Resumable: an existing, parseable file is skipped.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { needYes } from '../consent.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = path.resolve(opt('out', 'showcase-out'));
const only = opt('only') ? opt('only').split(',') : null;
const workers = Number(opt('workers', 3));
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const genres = JSON.parse(fs.readFileSync(path.join(here, 'genres.json'), 'utf8')).filter((g) => !only || only.includes(g.id));
const schema = path.join(here, 'concept.schema.json');
const written = (g) => { try { return JSON.parse(fs.readFileSync(path.join(out, 'concepts', `${g.id}.json`), 'utf8')).concepts?.length === 5; } catch { return false; } };
const todo = genres.filter((g) => !written(g));
if (todo.length) needYes('scripts/showcase-concepts/concepts.mjs', [
  `start ${todo.length} Codex agents (its default model), ${Math.min(workers, todo.length)} at a time, one for each genre without concepts`,
  'give each at most 12 minutes',
  'use the weekly allowance of the Codex login',
]);
fs.mkdirSync(path.join(out, 'concepts'), { recursive: true });

const prompt = (g) => `You are a senior game designer pitching to the owner of Poof, an AI game-development studio tool that builds playable games (story graphs, economy/balance sims, combat sims, catalogs of items/enemies, art pipelines) and wants showcase games to promote it.

Genre: ${g.name}. Reference experience: ${g.ref}. Target platform: ${g.platform}.

Write exactly 5 DISTINCT concepts for a new, original game in this genre (no existing IP, characters or names). Make the 5 differ in setting, tone and one core mechanic twist; at least one should be bold and unusual, at least one should be a safe crowd-pleaser. For each concept:
- slug: kebab-case, unique
- title, tagline (<= 10 words)
- pitch: <= 45 words, what the player does and feels
- coreLoop: one sentence, the 30-second to 30-minute loop
- twist: the one thing no one else in the genre does
- artDirection: <= 40 words, a REAL-TIME look a small team can build (e.g. flat-shaded low-poly 3D, cel-shaded 3D, pixel art, pre-rendered isometric sprites, flat 2D cutout rigs). Never a painting or print medium
- palette: 4-6 CSS hex colours that fit the art direction
- pofFit: which Poof capabilities it shows off (e.g. branching story graph, economy simulation, loot tables, combat balance, procedural levels, voice) - one sentence
- scopeNote: honest scope for a small team in 3 months, one sentence
- imagePrompt: a self-contained prompt for one 16:9 gameplay screenshot: fixed gameplay camera, ordinary moment of play, HUD, reused simple assets. Not key art, not an illustration
Return ONLY the JSON object with genre="${g.id}".`;

function run(g) {
  const file = path.join(out, 'concepts', `${g.id}.json`);
  return new Promise((resolve) => {
    const argv = ['exec', '--skip-git-repo-check', '-s', 'read-only', '--output-schema', `"${schema}"`, '-o', `"${file}"`, '--', '-'];
    const log = fs.openSync(path.join(out, 'concepts', `${g.id}.log`), 'w');
    const p = spawn('codex', argv, { shell: true, stdio: ['pipe', log, log], windowsHide: true });
    p.stdin.end(prompt(g));
    const t = setTimeout(() => spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }), 12 * 60_000);
    p.on('close', (c) => { clearTimeout(t); fs.closeSync(log); resolve(c === 0 ? 'ok' : `exit ${c}`); });
  });
}
for (const g of genres) if (!todo.includes(g)) console.log(g.id, 'skip');
await Promise.all(Array.from({ length: workers }, async () => {
  for (let g; (g = todo.shift());) console.log(g.id, await run(g));
}));
