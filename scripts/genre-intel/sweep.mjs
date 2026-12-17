#!/usr/bin/env node
/**
 * genre-intel sweep: find recently created, runnable-looking game repos per genre on GitHub.
 *   node scripts/genre-intel/sweep.mjs --days 14 --per-genre 15 --out <dir>
 * Writes <out>/manifest.json: { generatedAt, since, genres: { <id>: [repo...] } }.
 * Uses `gh search repos` (30 req/min); one call per query with a pause, so a full run stays under the limit.
 * Score = log10(stars+1)*2 + size/recency bonuses; forks, archived and tiny repos are dropped.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const days = Number(opt('days', 14));
const perGenre = Number(opt('per-genre', 15));
const out = path.resolve(opt('out', 'genre-intel-out'));
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const genres = JSON.parse(fs.readFileSync(path.join(here, 'genres.json'), 'utf8'));
const since = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const FIELDS = 'fullName,url,description,language,stargazersCount,size,createdAt,pushedAt,isFork,isArchived';

function search(q) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const raw = execFileSync('gh', ['search', 'repos', q, `--created=>=${since}`, '--limit', '60',
        '--sort', 'stars', '--json', FIELDS], { encoding: 'utf8', maxBuffer: 20e6 });
      return JSON.parse(raw);
    } catch (e) { sleep(5000 * (attempt + 1)); }
  }
  return [];
}
const STOP = /(aimbot|cheat|hack tool|crack|cracked|keygen|nsfw|porn|driver|emulator|wallet|crypto|exploit)/i;
fs.mkdirSync(out, { recursive: true });
const result = {};
for (const g of genres) {
  const seen = new Map();
  for (const q of g.queries) {
    for (const r of search(q)) {
      if (r.isFork || r.isArchived || r.size < 40) continue;
      if (STOP.test(`${r.fullName} ${r.description || ''}`)) continue;
      const prev = seen.get(r.fullName);
      const hits = (prev?.hits || 0) + 1;
      seen.set(r.fullName, { ...r, hits });
    }
    sleep(2500);
  }
  const scored = [...seen.values()].map((r) => ({
    ...r,
    score: Math.log10(r.stargazersCount + 1) * 2 + Math.min(r.size, 20000) / 5000 + r.hits * 1.5,
  })).sort((a, b) => b.score - a.score);
  result[g.id] = scored.slice(0, perGenre);
  console.log(`${g.id}: ${seen.size} candidates, kept ${result[g.id].length}`);
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), since, genres: result }, null, 1));
console.log('manifest ->', path.join(out, 'manifest.json'));
