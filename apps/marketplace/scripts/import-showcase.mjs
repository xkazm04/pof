#!/usr/bin/env node
// Imports the "Made with Poof" showcase media into apps/marketplace/public, for /showcase/.
//
// Usage (from apps/marketplace):  node scripts/import-showcase.mjs [--from <poof-showcase folder>] [--no-play]
// The source is the owner's poof-showcase folder (outside the repo, read-only), by default the sibling of the
// repo checkout (../../../poof-showcase from this app). The ids come from data/showcase.json.
//
// Writes (idempotent; files this script no longer produces are pruned from art/showcase):
//   public/art/showcase/covers/<id>.webp     800 px wide game-case cover (2:3), from covers/<id>--hero.png
//   public/art/showcase/covers/<id>-s.webp   400 px wide copy (the grid on narrow screens)
//   public/art/showcase/frames/<id>.webp     1280 px gameplay frame (the clip's poster), from showcase-site/img/<id>-a1.jpg
//   public/art/showcase/concepts/<id>.webp   640 px approved concept picture, from showcase-site/img/<id>-concept.jpg
//   public/art/showcase/clips/<id>.mp4       the gameplay clip, copied as is, from showcase-site/clips/<id>.mp4
//   public/play/<id>/                        the playable build, copied from games/<id>/dist (GIT-IGNORED: 17 to 177 MB
//                                            per game). Skipped with --no-play. The page works without it.
// The committed part (art/showcase) is kept under about 25 MB; the script prints the total.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const app = fileURLToPath(new URL('..', import.meta.url));
const argFrom = process.argv.indexOf('--from');
const from = argFrom > 0 ? path.resolve(process.argv[argFrom + 1]) : path.resolve(app, '../../../poof-showcase');
const withPlay = !process.argv.includes('--no-play');

const data = JSON.parse(fs.readFileSync(path.join(app, 'data/showcase.json'), 'utf8'));
const ids = data.games.map((g) => g.id);

const ART = path.join(app, 'public/art/showcase');
const PLAY = path.join(app, 'public/play');
const BUDGET = 25 * 1024 * 1024;

if (!fs.existsSync(from)) {
  console.error(`Source folder missing: ${from}\nPass --from <path to poof-showcase>.`);
  process.exit(1);
}

const src = {
  cover: (id) => path.join(from, 'covers', `${id}--hero.png`),
  frame: (id) => path.join(from, 'showcase-site/img', `${id}-a1.jpg`),
  concept: (id) => path.join(from, 'showcase-site/img', `${id}-concept.jpg`),
  clip: (id) => path.join(from, 'showcase-site/clips', `${id}.mp4`),
  dist: (id) => path.join(from, 'games', id, 'dist'),
};

const written = new Set();
const sameBytes = (file, buf) => fs.existsSync(file) && fs.statSync(file).size === buf.length && fs.readFileSync(file).equals(buf);

function put(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!sameBytes(file, buf)) fs.writeFileSync(file, buf);
  written.add(path.resolve(file));
  return buf.length;
}

function need(file) {
  if (!fs.existsSync(file)) {
    console.error(`Missing source: ${file}`);
    process.exit(1);
  }
  return file;
}

const webp = (file, width, quality) => sharp(need(file)).resize({ width, withoutEnlargement: true }).webp({ quality, effort: 6 }).toBuffer();

let bytes = 0;
for (const id of ids) {
  bytes += put(path.join(ART, 'covers', `${id}.webp`), await webp(src.cover(id), 800, 80));
  bytes += put(path.join(ART, 'covers', `${id}-s.webp`), await webp(src.cover(id), 400, 78));
  bytes += put(path.join(ART, 'frames', `${id}.webp`), await webp(src.frame(id), 1280, 78));
  bytes += put(path.join(ART, 'concepts', `${id}.webp`), await webp(src.concept(id), 640, 78));
  bytes += put(path.join(ART, 'clips', `${id}.mp4`), fs.readFileSync(need(src.clip(id))));
}

// Prune what this run did not produce.
for (const e of fs.readdirSync(ART, { withFileTypes: true, recursive: true })) {
  if (!e.isFile()) continue;
  const file = path.resolve(e.parentPath, e.name);
  if (!written.has(file)) {
    fs.rmSync(file);
    console.log(`pruned ${path.relative(app, file)}`);
  }
}

const mb = (n) => (n / 1024 / 1024).toFixed(2);
console.log(`art/showcase: ${written.size} files, ${mb(bytes)} MiB (budget ${mb(BUDGET)} MiB)`);
if (bytes > BUDGET) {
  console.error('Over the committed-media budget: shrink the clips or images before committing.');
  process.exitCode = 1;
}

// The playable builds: copied file by file, skipping files that already match by size and mtime.
function copyTree(from, to) {
  let n = 0;
  let size = 0;
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name);
    const b = path.join(to, e.name);
    if (e.isDirectory()) {
      const sub = copyTree(a, b);
      n += sub.n;
      size += sub.size;
      continue;
    }
    const s = fs.statSync(a);
    size += s.size;
    if (fs.existsSync(b)) {
      const t = fs.statSync(b);
      if (t.size === s.size && Math.abs(t.mtimeMs - s.mtimeMs) < 2) continue;
    }
    fs.copyFileSync(a, b);
    fs.utimesSync(b, s.atime, s.mtime);
    n++;
  }
  return { n, size };
}

if (withPlay) {
  for (const id of ids) {
    const dist = src.dist(id);
    if (!fs.existsSync(path.join(dist, 'index.html'))) {
      console.warn(`no build for ${id} (${dist}): the page shows its clip instead of Play`);
      continue;
    }
    const target = path.join(PLAY, id);
    const { n, size } = copyTree(dist, target);
    // Drop files an older build left behind (hashed asset names change between builds).
    for (const e of fs.readdirSync(target, { withFileTypes: true, recursive: true })) {
      if (!e.isFile()) continue;
      const rel = path.relative(target, path.join(e.parentPath, e.name));
      if (!fs.existsSync(path.join(dist, rel))) fs.rmSync(path.join(target, rel));
    }
    console.log(`play/${id}: ${mb(size)} MiB (${n} files copied)`);
  }
} else {
  console.log('--no-play: public/play left as it is');
}
