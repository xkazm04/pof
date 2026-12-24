#!/usr/bin/env node
/* eslint-disable no-console -- command-line tool; stdout is its interface. */
/**
 * The JavaScript each page of Poof loads before it can start, from the production build's own list. One JSON line per page:
 * `{ metric: "bundleKb", feature, page, value, gzipKb, chunks }`; `value` is uncompressed, since the browser parses that.
 * A shared chunk counts on every page that loads it, so the pages do not add up to the build.
 *
 *   node scripts/perf/bundle.mjs [--root .]      (after `npm run build`)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const at = process.argv.indexOf('--root'), root = path.resolve(at < 0 ? '.' : process.argv[at + 1]);
const FEATURE = { '/': 'floor-shell-find', '/voice': 'voice-page', '/art': 'art-page', '/sim': 'combat-lab-page', '/story': 'story-orrery' };
const file = path.join(root, '.next/diagnostics/route-bundle-stats.json');
if (!fs.existsSync(file)) { console.error(`${file} is missing: run "npm run build" first.`); process.exit(2); }
const routes = Object.values(JSON.parse(fs.readFileSync(file, 'utf8')));
for (const [page, feature] of Object.entries(FEATURE)) {
  const route = routes.find((r) => r.route === page);
  if (!route) { console.log(JSON.stringify({ metric: 'bundleKb', feature, page, error: 'the build lists no such page' })); continue; }
  const chunks = route.firstLoadChunkPaths.map((p) => fs.readFileSync(path.join(root, p))), kb = (list) => Number((list.reduce((n, b) => n + b.length, 0) / 1024).toFixed(1));
  console.log(JSON.stringify({ metric: 'bundleKb', feature, page, value: kb(chunks), gzipKb: kb(chunks.map((b) => zlib.gzipSync(b))), chunks: chunks.length }));
}
