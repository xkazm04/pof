#!/usr/bin/env node
/**
 * genre-intel step 2: shallow-clone the manifest's repos into a scratch dir OUTSIDE the repo.
 *   node scripts/genre-intel/clone.mjs --manifest <manifest.json> --dest <dir> [--only genreId] [--max-mb 150]
 * Each repo lands in <dest>/<genre>/<owner>__<repo>/ with .git removed (read-only evidence, no history needed).
 * Repos whose GitHub-reported size exceeds --max-mb are skipped. Writes <dest>/<genre>/_index.json. Exits 1 when a clone
 * failed; run it again to retry those. <dest> is marked as scratch (7 days), so the storage sweep ages it out.
 * Delete <dest> when the extraction is done (the playbooks cite repo + path + commit-free permalinks, not local paths).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { writeMarker } from '../storage/scratch.mjs';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const manifest = JSON.parse(fs.readFileSync(opt('manifest'), 'utf8'));
const dest = path.resolve(opt('dest', 'genre-intel-clones'));
const only = opt('only');
const maxKb = Number(opt('max-mb', 150)) * 1024;
fs.mkdirSync(dest, { recursive: true });
writeMarker(dest, { owner: 'poof', purpose: 'genre-intel clones (read-only evidence for the playbooks)', ttlDays: 7, createdBy: 'scripts/genre-intel/clone.mjs' });
let failed = 0;
for (const [genre, repos] of Object.entries(manifest.genres)) {
  if (only && genre !== only) continue;
  const gdir = path.join(dest, genre);
  fs.mkdirSync(gdir, { recursive: true });
  const index = [];
  for (const r of repos) {
    const dir = path.join(gdir, r.fullName.replace('/', '__'));
    if (r.size > maxKb) { console.log(`skip ${r.fullName} (${Math.round(r.size / 1024)} MB)`); continue; }
    // .git goes only once a clone is whole, so a folder that still has it was cut off (the timeout below kills git mid-way).
    if (fs.existsSync(path.join(dir, '.git'))) fs.rmSync(dir, { recursive: true, force: true });
    if (!fs.existsSync(dir)) {
      try {
        execFileSync('git', ['clone', '--depth', '1', '--quiet', r.url, dir], { stdio: 'pipe', timeout: 120000 });
        fs.rmSync(path.join(dir, '.git'), { recursive: true, force: true });
      } catch (e) {
        fs.rmSync(dir, { recursive: true, force: true });
        console.log(`fail ${r.fullName}: ${String(e.stderr || e.message).trim().split('\n').at(-1)}`); failed++; continue;
      }
    }
    index.push({ fullName: r.fullName, url: r.url, dir, stars: r.stargazersCount, language: r.language, createdAt: r.createdAt, description: r.description });
  }
  fs.writeFileSync(path.join(gdir, '_index.json'), JSON.stringify(index, null, 1));
  console.log(`${genre}: ${index.length} cloned`);
}
if (failed) { console.error(`${failed} clone(s) failed`); process.exitCode = 1; }
