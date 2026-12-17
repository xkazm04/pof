#!/usr/bin/env node
// Imports the prototypes' art into apps/marketplace/public/art, trimmed to the sizes the ported
// pages use, and writes the two manifests the pages read:
//   src/data/artSizes.json     widths/heights of every shelf image (replaces the prototype's art-sizes.js)
//   src/crate/artManifest.json the Crate's art, decoded from base64-in-JS bundles to webp files
//
// Usage (from apps/marketplace):  node scripts/import-art.mjs [--contest <path to .contest>]
// Sources are the git-ignored contest folders (read-only). Idempotent: a second run rewrites the
// same bytes; files this script no longer produces are removed from art/shelf and art/crate (never
// from art/ink, where the Ink port may add drawings of its own).
//
// Trim rules (see docs/architecture/marketplace.md, "Art pipeline"):
// - Covers: <id>-xs (420w) and <id>-s for all 240. Most covers are ~800w originals with only an
//   -xs copy; the original becomes <id>-s. Covers wider than 920 px (stage B g000-g008 and g040)
//   keep their 800w -s and the full <id>.webp, which the shelf's srcset and zoom request.
// - Genre images gg-<id>: full, -s, -xs (genre scene hero, genre spread, genre wall).
// - Shelf key art: only the names and sizes the retained routes use (the retired long-form
//   "What Poof does" page's plates are not imported; the agent dialog's `agent` is).
// - GTAI concept art: the webp and its -t thumbnail (the jpg originals are not used).
// - Crate: base64 data URIs in art-l/art-s/art2-l/art2-s.js -> <key>-l.webp / <key>-s.webp. The
//   still-print fallbacks (img/print-*) are not imported: Ink to Life is the fallback.
// - Ink: art/* as is. poof.svg and paper.png are byte-identical across the prototypes and are
//   served once, at /art/poof.svg and /art/paper.png.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('..', import.meta.url));
const argContest = process.argv.indexOf('--contest');
const contest = argContest > 0 ? path.resolve(process.argv[argContest + 1]) : path.resolve(app, '../../.contest');

const SHELF = path.join(contest, 'work/poof-shelf');
const CRATE = path.join(contest, 'arena/poof-what-scroll-r2/entries/claude-claude-opus-5-5_xhigh-v1/variant-1');
const INK = path.join(contest, 'arena/poof-what-scroll-r2/entries/codex-gpt-6.3-astra_xhigh-v1/variant-1');

const ART = path.join(app, 'public/art');
const OUT = {
  shelf: path.join(ART, 'shelf'),
  covers: path.join(ART, 'shelf/covers'),
  genres: path.join(ART, 'shelf/genres'),
  gtai: path.join(ART, 'shelf/gtai'),
  crate: path.join(ART, 'crate'),
  ink: path.join(ART, 'ink'),
};
const SIZES_JSON = path.join(app, 'src/data/artSizes.json');
const CRATE_JSON = path.join(app, 'src/crate/artManifest.json');

for (const dir of [SHELF, CRATE, INK]) {
  if (!fs.existsSync(dir)) {
    console.error(`Source folder missing: ${dir}\nThe contest sources are git-ignored; pass --contest <path> if they live elsewhere.`);
    process.exit(1);
  }
}

// ---------------------------------------------------------------- helpers

/** Width and height of a webp (VP8, VP8L or VP8X) or png from its header. */
function dimensions(buf, name) {
  if (buf.toString('ascii', 1, 4) === 'PNG') return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') throw new Error(`not a webp/png: ${name}`);
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  if (chunk === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
  }
  throw new Error(`unknown webp chunk ${chunk}: ${name}`);
}

const written = new Map(); // absolute path -> bytes, per output folder total
const sameBytes = (file, buf) => fs.existsSync(file) && fs.statSync(file).size === buf.length && fs.readFileSync(file).equals(buf);

/** Writes `buf` to `file` unless it already holds those bytes. Returns the bytes. */
function put(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!sameBytes(file, buf)) fs.writeFileSync(file, buf);
  written.set(path.resolve(file), buf.length);
  return buf;
}
const copy = (from, to) => put(to, fs.readFileSync(from));
const writeJson = (file, value) => put(file, Buffer.from(JSON.stringify(value, null, 1) + '\n'));
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

/** Removes files under `dir` this run did not write (only for folders the script owns outright). */
function prune(dir) {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    const file = path.resolve(entry.parentPath ?? entry.path, entry.name);
    if (!written.has(file)) {
      fs.rmSync(file);
      n++;
    }
  }
  return n;
}

// ---------------------------------------------------------------- shelf

const shelfImg = path.join(SHELF, 'site/img');
const games = JSON.parse(fs.readFileSync(path.join(SHELF, 'data/games.json'), 'utf8'));
const stageB = new Set(games.stageB);
const sizes = { covers: {}, genres: {}, shelf: {}, gtai: {} };

const record = (bucket, key, size, buf, name) => {
  (sizes[bucket][key] ??= {})[size] = dimensions(buf, name);
};

for (const g of games.games) {
  const full = fs.readFileSync(path.join(shelfImg, `${g.id}.webp`));
  const fullDim = dimensions(full, g.id);
  record('covers', g.id, 'xs', copy(path.join(shelfImg, `${g.id}-xs.webp`), path.join(OUT.covers, `${g.id}-xs.webp`)), `${g.id}-xs`);
  if (fullDim.w > 920) {
    // A wide cover: the prototype ships an 800w -s and the full original; both are requested.
    record('covers', g.id, 's', copy(path.join(shelfImg, `${g.id}-s.webp`), path.join(OUT.covers, `${g.id}-s.webp`)), `${g.id}-s`);
    record('covers', g.id, 'full', put(path.join(OUT.covers, `${g.id}.webp`), full), g.id);
    if (!stageB.has(g.id)) console.log(`  note: ${g.id} is wider than 920 px but not in stage B; its full size is kept (the shelf's srcset and zoom request it)`);
  } else {
    // The original IS the ~800w copy (the prototype made no -s for it): serve it as -s.
    record('covers', g.id, 's', put(path.join(OUT.covers, `${g.id}-s.webp`), full), g.id);
  }
}

const genreList = JSON.parse(fs.readFileSync(path.join(app, 'data/genres.json'), 'utf8'));
for (const k of genreList) {
  for (const [suffix, size] of [['', 'full'], ['-s', 's'], ['-xs', 'xs']]) {
    const name = `${k.img}${suffix}.webp`;
    record('genres', k.img, size, copy(path.join(shelfImg, name), path.join(OUT.genres, name)), name);
  }
}

// Key art the retained shelf routes use, with the sizes they request (from the prototype's code):
// cover duo (story/action: full, -m, -s), three moves (-s), stage B earn band (-s), certificate
// dialog (cert full), back cover, 18+ gate, play-sample end, store closing band, empty result,
// and the agent dialog (agent full).
const KEY_ART = {
  story: ['', '-m', '-s'],
  action: ['', '-m', '-s'],
  more: ['-s'],
  handoff: ['-s'],
  loop: ['-s'],
  cert: ['', '-s'],
  challenge: ['-s'],
  judge: ['-s'],
  backcover: ['', '-s'],
  gate: ['', '-s'],
  win: ['', '-s'],
  shelf: ['', '-s'],
  empty: ['', '-s'],
  agent: [''],
};
const sizeName = { '': 'full', '-m': 'm', '-s': 's' };
for (const [name, suffixes] of Object.entries(KEY_ART)) {
  for (const suffix of suffixes) {
    const file = `${name}${suffix}.webp`;
    record('shelf', name, sizeName[suffix], copy(path.join(shelfImg, file), path.join(OUT.shelf, file)), file);
  }
}
for (const svg of ['pop.svg', 'brush.svg']) copy(path.join(shelfImg, svg), path.join(OUT.shelf, svg));

for (const ref of JSON.parse(fs.readFileSync(path.join(SHELF, 'data/platform.json'), 'utf8')).realGameInDevelopment.art) {
  const base = path.basename(ref).replace(/\.jpg$/, '');
  for (const [suffix, size] of [['', 'full'], ['-t', 'thumb']]) {
    const file = `${base}${suffix}.webp`;
    record('gtai', base, size, copy(path.join(shelfImg, 'gtai', file), path.join(OUT.gtai, file)), file);
  }
}

// Shared once: byte-identical in all three prototypes.
const shared = {};
for (const [file, sources] of Object.entries({
  'poof.svg': [path.join(shelfImg, 'poof.svg'), path.join(CRATE, 'img/poof.svg'), path.join(INK, 'art/poof.svg')],
  'paper.png': [path.join(shelfImg, 'paper.png'), path.join(INK, 'art/paper.png')],
})) {
  const hashes = new Set(sources.map((s) => sha(fs.readFileSync(s))));
  if (hashes.size !== 1) throw new Error(`${file} differs between prototypes; cannot share one copy`);
  shared[file] = copy(sources[0], path.join(ART, file)).length;
}

writeJson(SIZES_JSON, {
  note: 'Generated by scripts/import-art.mjs. Pixel sizes of every shelf image under /art/shelf. covers: xs (420w) and s for all; full only where the source is wider than 920 px.',
  base: { covers: '/art/shelf/covers/', genres: '/art/shelf/genres/', shelf: '/art/shelf/', gtai: '/art/shelf/gtai/' },
  ...sizes,
});

// ---------------------------------------------------------------- crate

const bundles = [
  { set: 1, size: 'l', file: 'art-l.js', global: 'POOF_ART' },
  { set: 1, size: 's', file: 'art-s.js', global: 'POOF_ART' },
  { set: 2, size: 'l', file: 'art2-l.js', global: 'POOF_ART2' },
  { set: 2, size: 's', file: 'art2-s.js', global: 'POOF_ART2' },
];
const crate = {};
for (const b of bundles) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(CRATE, b.file), 'utf8'), sandbox);
  const art = sandbox.window[b.global];
  for (const [key, [w, h, uri]] of Object.entries(art)) {
    if (!/^[A-Za-z0-9_-]+$/.test(key)) throw new Error(`unsafe crate key ${key}`);
    const m = /^data:image\/webp;base64,(.+)$/.exec(uri);
    if (!m) throw new Error(`crate ${key} is not a webp data URI`);
    const buf = Buffer.from(m[1], 'base64');
    const dim = dimensions(buf, key);
    if (dim.w !== w || dim.h !== h) throw new Error(`crate ${key}-${b.size}: header ${dim.w}x${dim.h} != bundle ${w}x${h}`);
    put(path.join(OUT.crate, `${key}-${b.size}.webp`), buf);
    const entry = (crate[key] ??= { set: b.set });
    if (entry.set !== b.set) throw new Error(`crate key ${key} is in both sets`);
    entry[b.size] = `/art/crate/${key}-${b.size}.webp`;
    entry[`${b.size}w`] = w;
    entry[`${b.size}h`] = h;
  }
}
for (const [key, e] of Object.entries(crate)) if (!e.l || !e.s) throw new Error(`crate ${key} lacks a size`);
writeJson(CRATE_JSON, crate);

// ---------------------------------------------------------------- ink

for (const file of fs.readdirSync(path.join(INK, 'art'))) {
  if (file === 'poof.svg' || file === 'paper.png') continue; // served once at /art/
  copy(path.join(INK, 'art', file), path.join(OUT.ink, file));
}

// ---------------------------------------------------------------- prune + report

const pruned = prune(OUT.shelf) + prune(OUT.crate);

const total = (dir) => {
  let bytes = 0, files = 0;
  for (const [file, n] of written) if (file.startsWith(path.resolve(dir) + path.sep)) { bytes += n; files++; }
  return { files, bytes };
};
const mb = (n) => (n / 1048576).toFixed(2) + ' MB';
const rows = [
  ['shelf/covers', OUT.covers],
  ['shelf/genres', OUT.genres],
  ['shelf/gtai', OUT.gtai],
  ['crate', OUT.crate],
  ['ink', OUT.ink],
];
let all = 0, allFiles = 0;
console.log('public/art written by this run:');
for (const [label, dir] of rows) {
  const t = total(dir);
  all += t.bytes; allFiles += t.files;
  console.log(`  ${label.padEnd(14)} ${String(t.files).padStart(4)} files  ${mb(t.bytes)}`);
}
const keyArt = [...written].filter(([f]) => path.dirname(f) === path.resolve(OUT.shelf));
const keyBytes = keyArt.reduce((s, [, n]) => s + n, 0);
all += keyBytes; allFiles += keyArt.length;
console.log(`  ${'shelf (key art)'.padEnd(14)} ${String(keyArt.length).padStart(4)} files  ${mb(keyBytes)}`);
const sharedBytes = Object.values(shared).reduce((s, n) => s + n, 0);
all += sharedBytes; allFiles += Object.keys(shared).length;
console.log(`  ${'shared'.padEnd(14)} ${String(Object.keys(shared).length).padStart(4)} files  ${mb(sharedBytes)}`);
console.log(`  ${'total'.padEnd(14)} ${String(allFiles).padStart(4)} files  ${mb(all)}`);
console.log(`manifests: src/data/artSizes.json (${Object.keys(sizes.covers).length} covers, ${Object.keys(sizes.genres).length} genres), src/crate/artManifest.json (${Object.keys(crate).length} keys)`);
if (pruned) console.log(`removed ${pruned} stale file(s) from art/shelf and art/crate`);
