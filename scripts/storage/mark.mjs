#!/usr/bin/env node
/* eslint-disable no-console -- a CLI: printing is its output */
// Claim a folder for the storage sweep: writes <dir>/.poof-scratch.json (scratch.mjs writeMarker).
//   node scripts/storage/mark.mjs <dir> --owner <game|poof> --purpose "<what it is>" [--ttl-days N | --keep]
// --keep: no ttl; the sweep reports it but never removes it. Default ttl 7 days after the newest file.
// Refuses a git repository root (repos manage their own retention) and a missing folder. Exit 2 on usage.
import { existsSync, lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeMarker } from './scratch.mjs';

const USAGE = 'usage: node scripts/storage/mark.mjs <dir> --owner <game|poof> --purpose "<text>" [--ttl-days N | --keep]';

/** @param {string[]} argv @param {{ out?: (l: string) => void, err?: (l: string) => void }} [io] */
export function main(argv, { out = console.log, err = console.error } = {}) {
  /** @type {{ dir: string | null, owner: string | null, purpose: string | null, ttlDays: number | null }} */
  const o = { dir: null, owner: null, purpose: null, ttlDays: 7 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--owner') o.owner = argv[++i];
    else if (a === '--purpose') o.purpose = argv[++i];
    else if (a === '--keep') o.ttlDays = null;
    else if (a === '--ttl-days' && /^[1-9]\d*$/.test(argv[i + 1] ?? '')) o.ttlDays = Number(argv[++i]);
    else if (!a.startsWith('--') && !o.dir) o.dir = resolve(a);
    else { err(`mark: bad argument ${a}\n${USAGE}`); return 2; }
  }
  if (!o.dir || !o.owner || !o.purpose) { err(USAGE); return 2; }
  if (!existsSync(o.dir) || !lstatSync(o.dir).isDirectory() || lstatSync(o.dir).isSymbolicLink()) { err(`mark: ${o.dir} is not a real folder`); return 2; }
  if (existsSync(join(o.dir, '.git'))) { err(`mark: ${o.dir} is a git repository; give it its own retention instead`); return 2; }
  const m = writeMarker(o.dir, { owner: o.owner, purpose: o.purpose, ttlDays: o.ttlDays, createdBy: 'scripts/storage/mark.mjs' });
  out(`mark: ${o.dir} -> owner ${m.owner}, ${m.ttlDays === null ? 'keep' : `ttl ${m.ttlDays} d`}: ${m.purpose}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2)));
