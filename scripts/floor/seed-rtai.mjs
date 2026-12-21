#!/usr/bin/env node
/* eslint-disable no-console -- CLI harness; stdout is its interface. */
/**
 * Seed RTAI's owner-approved Floor Plan content into a running Poof through the REAL write ops (port plan, owner
 * decision 5 and the Director's rule "RTAI's approved content is seeded through the real write ops, not copied into
 * the app"). Dry run by default: prints every copy and POST it would make, with counts. `--apply` copies and writes.
 *
 *   node scripts/floor/seed-rtai.mjs [--base http://localhost:3001] [--proto <prototype folder>] [--pof-dir <dir>] [--apply]
 *
 * Steps (in this order, each one write to `POST <base>/api/games/rtai/status/write`):
 *  1. `setLore` from the prototype's `data/lore.json` (`schema` dropped, `format: "pof.lore/1"`, null keys removed:
 *     pof.lore/1 omits optional keys, never null).
 *  2. Copy `data/l2media/rtai/survey/*.webp` to `<pof-dir>/survey/`, then `setSurvey` from its `survey.json` with each
 *     `file` rewritten to `survey/<name>.webp` (relative to `~/.pof/games/rtai/`, where the readers look second).
 *  3. Copy every L2 media file of RTAI (`data/l2.json` games.rtai, files under `data/l2media/rtai/`) to
 *     `<pof-dir>/media/...`, then `importAssets` with each file's media facts (`AssetMediaSchema`): `for` = the page's
 *     L1 row `{ node, id }` + the pipeline stage key (zones: no stage; graphics: node `graphics`, id `game`, stage = the
 *     section; the district zone map: node `zone-maps`). Asset id = the path relative to `<pof-dir>`; a file two
 *     records share gets one extra id per further record (`l2/<kind>/<key>/<stage>/<file>`) with the same `path`.
 *
 * `<pof-dir>` defaults to `<dir of POF_DB_PATH or ~/.pof/pof.db>/games/rtai`. The operator token, when the server has one,
 * comes from `POF_OPERATOR_TOKEN` (sent as `Authorization: Bearer`). Nothing here writes outside `<pof-dir>`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
export const DEFAULT_PROTO = path.join(REPO, '.contest', 'prototypes', 'floorplan-v2-baseline');
const GAME = 'rtai';
const BY = 'Claude Code';

/** `<dir of the DB>/games/rtai`, as Poof's readers compute it (`pofGameDir`). */
export function defaultPofDir(env = process.env) {
  const db = env.POF_DB_PATH || path.join(os.homedir(), '.pof', 'pof.db');
  return path.join(path.dirname(path.resolve(db)), 'games', GAME);
}

/** Remove every null-valued key (and null array entries), deeply: the contracts omit optional keys, never null. */
export function stripNulls(v) {
  if (Array.isArray(v)) return v.filter((x) => x !== null).map(stripNulls);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) if (x !== null && x !== undefined) out[k] = stripNulls(x);
    return out;
  }
  return v;
}

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
/** `l2media/rtai/<rest>` -> `media/<rest>`; the survey folder keeps its own name. */
const destRel = (protoPath) => protoPath.replace(/^l2media\/rtai\/survey\//, 'survey/').replace(/^l2media\/rtai\//, 'media/');

/* ------------------------------------------------------------ lore */

export function lorePayload(proto) {
  const raw = readJson(path.join(proto, 'data', 'lore.json'));
  const rest = { ...raw };
  delete rest.schema;
  return stripNulls({ ...rest, format: 'pof.lore/1', game: GAME, by: BY });
}

/* ------------------------------------------------------------ survey */

export function surveyPlan(proto) {
  const dir = path.join(proto, 'data', 'l2media', 'rtai', 'survey');
  const doc = readJson(path.join(dir, 'survey.json'));
  const copies = [];
  const items = doc.items.map((it) => {
    const file = destRel(it.file);
    copies.push({ src: path.join(proto, 'data', it.file), rel: file });
    return stripNulls({ ...it, file });
  });
  return { copies, body: { format: 'pof.survey/1', items, by: BY } };
}

/* ------------------------------------------------------------ L2 media */

const MEDIA_KEYS = ['kind', 'basis', 'from', 'concept', 'cells', 'timing', 'text', 'temp', 'note', 'bytes', 'w', 'h', 'frames'];

/** Every media item of RTAI's L2 pages with the record and stage it belongs to. */
export function collectL2Media(proto) {
  const g = readJson(path.join(proto, 'data', 'l2.json')).games[GAME];
  const out = [];
  const visit = (o, ctx) => {
    if (Array.isArray(o)) { o.forEach((x) => visit(x, ctx)); return; }
    if (!o || typeof o !== 'object') return;
    if (typeof o.path === 'string' && /^l2media\/rtai\//.test(o.path) && typeof o.type === 'string') out.push({ ...ctx, m: o });
    // A pipeline stage ({ key, label, state }) names the stage of everything under it.
    const stage = typeof o.key === 'string' && typeof o.label === 'string' && typeof o.state === 'string' ? o.key : ctx.stage;
    for (const v of Object.values(o)) visit(v, { ...ctx, stage });
  };
  for (const [kind, pages] of Object.entries(g)) {
    for (const [key, page] of Object.entries(pages)) {
      if (kind === 'graphics') {
        for (const [section, val] of Object.entries(page)) {
          if (!val || typeof val !== 'object') continue;
          visitGraphics(val, section, out);
        }
        continue;
      }
      if (kind === 'zoneMaps') { if (page.image) out.push({ kind, key, for: { node: 'zone-maps', id: key, stage: 'map' }, m: page.image }); continue; }
      const l1 = page.l1;
      if (!l1) continue;
      visit(page, { kind, key, l1 });
    }
  }
  for (const it of out) if (!it.for) it.for = stripNulls({ node: it.l1.node, id: it.l1.id, stage: it.kind === 'zone' ? undefined : it.stage });
  return out;
}

/** Graphics media: node `graphics`, id `game`, stage = the section path (`current`, `variants.variant-1`). */
function visitGraphics(val, section, out) {
  const walk = (o, stage) => {
    if (Array.isArray(o)) { o.forEach((x) => walk(x, stage)); return; }
    if (!o || typeof o !== 'object') return;
    if (typeof o.path === 'string' && /^l2media\/rtai\//.test(o.path) && typeof o.type === 'string') {
      out.push({ kind: 'graphics', key: '_game', for: { node: 'graphics', id: 'game', stage }, m: o });
      return;
    }
    const sub = typeof o.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9:._-]*$/.test(o.id) ? `${section}.${o.id}` : stage;
    for (const v of Object.values(o)) walk(v, sub);
  };
  walk(val, section);
}

export function mediaPlan(proto) {
  const items = collectL2Media(proto);
  const copies = new Map();
  const assets = [];
  const seenFor = new Map(); // path -> Set of "node/id/stage"
  const order = new Map();
  for (const it of items) {
    const rel = destRel(it.m.path);
    copies.set(rel, path.join(proto, 'data', it.m.path));
    const recKey = `${it.for.node}/${it.for.id}/${it.for.stage ?? ''}`;
    const seen = seenFor.get(rel) ?? new Set();
    if (seen.has(recKey)) continue; // the same file twice in one stage of one record: once
    const first = seen.size === 0;
    seen.add(recKey);
    seenFor.set(rel, seen);
    const n = order.get(recKey) ?? 0;
    order.set(recKey, n + 1);
    const media = stripNulls({ type: it.m.type, for: it.for, ...Object.fromEntries(MEDIA_KEYS.map((k) => [k, it.m[k]])), order: n });
    const id = first ? rel : `l2/${it.for.node}/${it.for.id}/${it.for.stage ?? 'page'}/${path.posix.basename(rel)}`.replace(/[^A-Za-z0-9._\-/ ]/g, '-');
    assets.push(stripNulls({ id, name: String(it.m.label).slice(0, 4000), category: `floor-${it.kind === 'zoneMaps' ? 'zone' : it.kind}`, source: it.m.from, path: rel, media }));
  }
  return { copies: [...copies].map(([rel, src]) => ({ src, rel })), body: { assets, by: BY } };
}

/* ------------------------------------------------------------ run */

export function buildSeed(proto = DEFAULT_PROTO) {
  const survey = surveyPlan(proto);
  const media = mediaPlan(proto);
  return {
    copies: [...survey.copies, ...media.copies],
    ops: [
      { op: 'setLore', body: lorePayload(proto) },
      { op: 'setSurvey', body: survey.body },
      { op: 'importAssets', body: media.body },
    ],
  };
}

function args(argv) {
  const a = { base: 'http://localhost:3001', proto: DEFAULT_PROTO, pofDir: defaultPofDir(), apply: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--apply') a.apply = true;
    else if (k === '--base') a.base = argv[++i];
    else if (k === '--proto') a.proto = path.resolve(argv[++i]);
    else if (k === '--pof-dir') a.pofDir = path.resolve(argv[++i]);
    else throw new Error(`unknown argument ${k}`);
  }
  return a;
}

async function post(base, op, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.POF_OPERATOR_TOKEN) headers.Authorization = `Bearer ${process.env.POF_OPERATOR_TOKEN}`;
  const r = await fetch(`${base}/api/games/${GAME}/status/write`, { method: 'POST', headers, body: JSON.stringify({ op, ...body }) });
  const j = await r.json().catch(() => ({ success: false, error: `HTTP ${r.status}, not JSON` }));
  if (!j.success) throw new Error(`${op} refused (${r.status}): ${j.error}`);
  return j.data;
}

async function main() {
  const a = args(process.argv.slice(2));
  const plan = buildSeed(a.proto);
  const missing = plan.copies.filter((c) => !fs.existsSync(c.src));
  if (missing.length) throw new Error(`${missing.length} source files are missing, first: ${missing[0].src}`);
  const bytes = plan.copies.reduce((n, c) => n + fs.statSync(c.src).size, 0);
  const lore = plan.ops[0].body;
  console.log(`${a.apply ? 'APPLY' : 'DRY RUN'} -> ${a.base} (game ${GAME}), files into ${a.pofDir}`);
  console.log(`copy: ${plan.copies.length} files, ${(bytes / 1048576).toFixed(1)} MB (${plan.copies.filter((c) => c.rel.startsWith('survey/')).length} survey, ${plan.copies.filter((c) => c.rel.startsWith('media/')).length} media)`);
  console.log(`setLore: ${lore.characters.length} characters, ${lore.places.length} places, ${lore.timeline.length} events, ${lore.factions.length} factions, ${lore.threads.length} threads, ${lore.gaps.length} gaps`);
  console.log(`setSurvey: ${plan.ops[1].body.items.length} captures over ${new Set(plan.ops[1].body.items.map((i) => i.l1)).size} rows`);
  const assets = plan.ops[2].body.assets;
  const byCat = {};
  for (const x of assets) byCat[x.category] = (byCat[x.category] ?? 0) + 1;
  console.log(`importAssets: ${assets.length} media assets (${Object.entries(byCat).map(([k, v]) => `${k} ${v}`).join(', ')})`);
  if (!a.apply) { console.log('dry run: nothing copied, nothing written (add --apply)'); return; }
  for (const c of plan.copies) {
    const dst = path.join(a.pofDir, ...c.rel.split('/'));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(c.src, dst);
  }
  console.log(`copied ${plan.copies.length} files`);
  for (const { op, body } of plan.ops) console.log(op, JSON.stringify(await post(a.base, op, body)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
