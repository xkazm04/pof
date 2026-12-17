#!/usr/bin/env node
// Post-build step for the static export: gives each route's payload segments the names the client router asks for.
//
// Next 16.5's static export writes a segment under a folder per dot:  make/decision-story/__next.make/$d$framework/__PAGE__.txt
// The client router asks for it by one dotted name:                   make/decision-story/__next.make.$d$framework.__PAGE__.txt
// On a static host the second URL is a 404, so every prefetch failed. This copies (never moves; the originals
// stay, in case a later Next version asks for them) each nested file to the dotted name beside its folder.
// Idempotent: a copy that already matches is left alone. It only writes under the export directory.
//
// Usage (from apps/marketplace, after `next build`):  node scripts/flatten-segments.mjs [exportDir]
// exportDir defaults to $POOF_MARKET_DIST_DIR, else `out`.
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SEGMENT_DIR = /^__next\./;

/** For a path relative to the export root (forward slashes), the dotted twin the router asks for, or null. */
export function dottedName(rel) {
  const parts = rel.split('/');
  const at = parts.findIndex((p) => SEGMENT_DIR.test(p));
  if (at < 0 || at === parts.length - 1) return null; // no segment folder, or the folder itself
  const tail = parts.slice(at);
  return [...parts.slice(0, at), tail.join('.')].join('/');
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

/** Copies every nested segment file to its dotted twin under `root`. Returns { copied, kept }. */
export function flattenSegments(root) {
  let copied = 0;
  let kept = 0;
  for (const file of [...walk(root)]) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    if (rel.startsWith('_next/') || !rel.endsWith('.txt')) continue;
    const twin = dottedName(rel);
    if (!twin) continue;
    const to = path.join(root, ...twin.split('/'));
    if (existsSync(to) && readFileSync(to).equals(readFileSync(file))) {
      kept += 1;
      continue;
    }
    copyFileSync(file, to);
    copied += 1;
  }
  return { copied, kept };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(process.argv[2] ?? process.env.POOF_MARKET_DIST_DIR ?? 'out');
  if (!existsSync(root)) {
    process.stderr.write(`flatten-segments: no export directory at ${root}\n`);
    process.exit(1);
  }
  const { copied, kept } = flattenSegments(root);
  process.stdout.write(`flatten-segments: ${copied} copied, ${kept} already in place (${root})\n`);
}
