#!/usr/bin/env node
/* eslint-disable no-console -- CLI harness; stdout is its interface. */
/**
 * Backfill the media facts Poof measures at ingest (`src/lib/game-status/mediaFacts.ts`: a GIF's frame times, size and
 * frame strip; an audio file's duration and peaks) for media a game registered before ingest measured them.
 *
 *   node scripts/floor/seed-media-facts.mjs [--game rtai] [--base http://localhost:3001] [--db <pof.db>] [--batch 40] [--apply]
 *
 * Reads the game's registered media rows (`gs_assets` with `media_json`) from the DB, READ-ONLY, and re-posts each GIF
 * and audio row unchanged through the real op (`POST <base>/api/games/<game>/status/write`, `importAssets`), which
 * measures the files and stores the facts; every other field is sent exactly as stored. Dry run by default: prints
 * what it would re-post and how many already carry facts. The operator token, when the server has one, comes from
 * `POF_OPERATOR_TOKEN`.
 */
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const FIELDS = ['category', 'stage', 'licence', 'source', 'tool', 'model', 'path'];

function args(argv) {
  const a = { game: 'rtai', base: 'http://localhost:3001', db: process.env.POF_DB_PATH || path.join(os.homedir(), '.pof', 'pof.db'), batch: 40, apply: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--apply') a.apply = true;
    else if (k === '--game') a.game = argv[++i];
    else if (k === '--base') a.base = argv[++i];
    else if (k === '--db') a.db = path.resolve(argv[++i]);
    else if (k === '--batch') a.batch = Math.max(1, Number(argv[++i]) || 40);
    else throw new Error(`unknown argument ${k}`);
  }
  return a;
}

/** True when the stored facts already hold what ingest measures for the type. */
export function hasFacts(media) {
  if (media.type === 'gif') return Array.isArray(media.frames) && typeof media.strip === 'string';
  if (media.type === 'audio') return Array.isArray(media.peaks) && media.peaks.length > 0 && typeof media.durationMs === 'number';
  return true;
}

/** The stored row as an `importAssets` entry: every stored field, nothing added. */
export function assetOf(row) {
  const out = { id: row.id, name: row.name, media: JSON.parse(row.media_json) };
  for (const f of FIELDS) if (row[f] !== null && row[f] !== undefined) out[f] = row[f];
  return out;
}

export function readRows(dbPath, game) {
  const Database = require('better-sqlite3');
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    return db.prepare(`SELECT id, name, ${FIELDS.join(', ')}, media_json FROM gs_assets WHERE game_id = ? AND media_json IS NOT NULL ORDER BY id`).all(game);
  } finally {
    db.close();
  }
}

async function post(base, game, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.POF_OPERATOR_TOKEN) headers.Authorization = `Bearer ${process.env.POF_OPERATOR_TOKEN}`;
  const r = await fetch(`${base}/api/games/${encodeURIComponent(game)}/status/write`, { method: 'POST', headers, body: JSON.stringify({ op: 'importAssets', ...body }) });
  const j = await r.json().catch(() => ({ success: false, error: `HTTP ${r.status}, not JSON` }));
  if (!j.success) throw new Error(`importAssets refused (${r.status}): ${j.error}`);
  return j.data;
}

function summary(rows) {
  const assets = rows.map(assetOf);
  const by = {};
  for (const x of assets) {
    const t = x.media.type;
    by[t] ??= { total: 0, withFacts: 0 };
    by[t].total++;
    if (hasFacts(x.media)) by[t].withFacts++;
  }
  return { assets, by };
}

async function main() {
  const a = args(process.argv.slice(2));
  const { assets, by } = summary(readRows(a.db, a.game));
  console.log(`${a.apply ? 'APPLY' : 'DRY RUN'} -> ${a.base} (game ${a.game}), DB read-only: ${a.db}`);
  console.log(`registered media: ${assets.length} (${Object.entries(by).map(([t, v]) => `${t} ${v.total}, ${v.withFacts} with facts`).join('; ')})`);
  const todo = assets.filter((x) => (x.media.type === 'gif' || x.media.type === 'audio') && !hasFacts(x.media));
  console.log(`to re-ingest: ${todo.length} (${todo.filter((x) => x.media.type === 'gif').length} gif, ${todo.filter((x) => x.media.type === 'audio').length} audio), in batches of ${a.batch}`);
  if (!a.apply) { console.log('dry run: nothing written (add --apply)'); return; }
  const total = { added: 0, updated: 0, unchanged: 0, measured: 0, unmeasured: [] };
  for (let i = 0; i < todo.length; i += a.batch) {
    const d = await post(a.base, a.game, { assets: todo.slice(i, i + a.batch), by: 'Claude Code' });
    total.added += d.added; total.updated += d.updated; total.unchanged += d.unchanged;
    total.measured += d.mediaFacts?.measured ?? 0;
    total.unmeasured.push(...(d.mediaFacts?.unmeasured ?? []));
    console.log(`batch ${i / a.batch + 1}: ${JSON.stringify({ added: d.added, updated: d.updated, unchanged: d.unchanged, measured: d.mediaFacts?.measured })}`);
  }
  console.log(`done: ${JSON.stringify({ ...total, unmeasured: total.unmeasured.length })}`);
  for (const u of total.unmeasured) console.log(`  unmeasured ${u.id}: ${u.reason}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
