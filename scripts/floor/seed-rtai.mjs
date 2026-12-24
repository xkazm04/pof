#!/usr/bin/env node
/* eslint-disable no-console -- CLI harness; stdout is its interface. */
/**
 * Seed RTAI's owner-approved Floor Plan content into a running Poof through the REAL write ops (port plan, owner
 * decision 5 and the Director's rule "RTAI's approved content is seeded through the real write ops, not copied into
 * the app"). Dry run by default: prints every copy and POST it would make, with counts. `--apply` copies and writes.
 *
 *   node scripts/floor/seed-rtai.mjs [--base http://localhost:3001] [--proto <prototype folder>] [--pof-dir <dir>]
 *     [--game-root <RTAI repo>] [--only lore,survey,media,economy,achievements,structure] [--apply]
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
 *  4. `setProduction { economy }`: the economy items the owner approved (the prototype's staged L1 economy rows that are
 *     not decision cards), each with the sentence it is read from. Before any write the seed checks every quote
 *     against the live decision text (`GET /status`) and every stated value against its file in the game repo; a
 *     quote or value that no longer holds stops the seed (nothing is invented or carried stale).
 *  5. `setProduction { achievements }` from the game repo's `steam/achievements/achievements.json` and
 *     `project/data/generated/achievements_runtime.json` (the stager's rules: a brief is a partial icon, a trigger is
 *     done conditions, an id in the runtime file is wired = partial, done only with `build/evidence/achievements.json`);
 *     the planned total only when the live `tech.online` decision states it.
 *  6. `setStructure`: the two areas the approved plan had and no data derives (`affixes` not in this genre, per
 *     `GTAI_OMITTED`; `cutscenes` with no source), over the five default groups; every derived area keeps its place.
 *
 * `--only` runs the named steps (default: all). `<game-root>` defaults to the sibling `../gtai` checkout.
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
export const DEFAULT_GAME_ROOT = path.resolve(REPO, '..', 'gtai');
export const STEPS = ['lore', 'survey', 'media', 'economy', 'achievements', 'structure'];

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

/* ------------------------------------------------------------ economy */

/** The approved economy rows that are not decision cards, as `EconomyEntrySchema` items (no value where none is stated). */
export function economyPayload(proto) {
  const c = readJson(path.join(proto, 'data', 'l1.json')).collections[GAME].economy;
  const economy = c.rows.map((r) => stripNulls({
    id: r.id, name: r.name, kind: r.ecoKind, state: r.state, mode: r.mode, into: r.into, from: r.from, decision: r.decision,
    value: r.value, valueNote: r.valueNote, valueSource: r.valueSource, stateNote: r.stateNote, rungs: r.rungs,
    quote: r.quote, source: r.source,
  }));
  return { economy, by: BY };
}

/** The decision's own text: its answer, else its proposal. */
const decisionText = (dim) => (dim ? [dim.answer, dim.proposal].filter((x) => typeof x === 'string').join(' ') : '');

/** Every quote must still be in its decision; every stated value must still be in the file it names. Returns problems. */
export function checkEconomy(body, dimensions, gameRoot) {
  const problems = [];
  for (const e of body.economy) {
    if (e.decision) {
      const text = decisionText(dimensions[e.decision]);
      if (!text) problems.push(`${e.id}: decision ${e.decision} has no text in the live status`);
      else if (!text.includes(e.quote)) problems.push(`${e.id}: quote not found in ${e.decision}: ${JSON.stringify(e.quote)}`);
    }
    if (e.value !== undefined) {
      const m = /^(\S+\.json) ([\w.]+)$/.exec(e.valueSource ?? '');
      if (!m) { problems.push(`${e.id}: value ${JSON.stringify(e.value)} has no checkable source (<file.json> <key.path>)`); continue; }
      const file = path.join(gameRoot, ...m[1].split('/'));
      if (!fs.existsSync(file)) { problems.push(`${e.id}: ${m[1]} is not in the game repo`); continue; }
      const v = m[2].split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), readJson(file));
      const digits = String(e.value).replace(/[^0-9]/g, '');
      if (typeof v !== 'number' || !digits.startsWith(String(v))) problems.push(`${e.id}: ${m[1]} ${m[2]} is ${JSON.stringify(v)}, the item says ${JSON.stringify(e.value)}`);
    }
  }
  return problems;
}

/* ------------------------------------------------------------ achievements */

const ACH_FILE = 'steam/achievements/achievements.json';
const ACH_RUNTIME = 'project/data/generated/achievements_runtime.json';
const ACH_EVIDENCE = 'build/evidence/achievements.json';

/** `setProduction { achievements }` from the game repo's files; `planned` from the live `tech.online` text when it states one. */
export function achievementsPayload(gameRoot, dimensions = {}) {
  const a = readJson(path.join(gameRoot, ...ACH_FILE.split('/')));
  const rtFile = path.join(gameRoot, ...ACH_RUNTIME.split('/'));
  const rt = fs.existsSync(rtFile) ? new Set(readJson(rtFile).achievements.map((x) => x.id)) : new Set();
  const evidence = fs.existsSync(path.join(gameRoot, ...ACH_EVIDENCE.split('/')));
  const items = a.achievements.map((x) => stripNulls({
    id: x.id, name: x.name?.english ?? x.id, description: x.desc?.english, block: x.block, hidden: x.hidden, missable: x.missable,
    trigger: x.trigger?.on, stat: x.stat ? { id: x.stat.id, goal: x.stat.goal } : undefined, iconBrief: x.icon?.brief,
    stages: {
      icon: x.icon?.path || x.icon?.file ? 'done' : x.icon?.brief ? 'partial' : 'todo',
      conditions: x.trigger ? 'done' : 'todo',
      implemented: rt.has(x.id) ? (evidence ? 'done' : 'partial') : 'todo',
    },
  }));
  const online = decisionText(dimensions['tech.online']);
  const m = /achievements \((\d+(?:-\d+)?) planned/.exec(online);
  return {
    achievements: stripNulls({
      source: `game repo ${ACH_FILE} + ${ACH_RUNTIME}`,
      basis: {
        icon: `derived: ${ACH_FILE} icon.brief -> partial (a brief, no picture file); an icon file -> done; none -> missing`,
        conditions: `real: ${ACH_FILE} trigger (on / where / unlock_when) -> done`,
        implemented: `derived: id in ${ACH_RUNTIME} -> partial (wired, unproven); done only with ${ACH_EVIDENCE}${evidence ? '' : ' (absent today)'}`,
      },
      planned: m ? { value: m[1], decision: 'tech.online', quote: m[0], source: 'status dimensions["tech.online"]' } : undefined,
      items,
    }),
    by: BY,
  };
}

/* ------------------------------------------------------------ structure */

/** The five default groups (`src/lib/floor/read/l0/structure.ts` DEFAULT_GROUPS) and the two areas no data derives. */
export function structurePayload() {
  return {
    format: 'pof.floor-structure/1',
    groups: [
      { id: 'equipment', label: 'Equipment', order: 0 },
      { id: 'story', label: 'Story and progression', order: 1 },
      { id: 'assets', label: 'Assets (audio, art, video)', order: 2 },
      { id: 'gameplay', label: 'Gameplay', order: 3 },
      { id: 'core', label: 'Core', order: 4 },
    ],
    areas: [
      {
        id: 'affixes', group: 'equipment', label: 'Affixes / loot / crafting', state: 'not-in-genre',
        note: 'deliberately omitted for this crime sandbox: affixes, loot tables, items and crafting are ARPG pipelines GTAI does not use (GTAI_OMITTED in the game manifest)',
        source: 'src/lib/games/gtai.ts GTAI_OMITTED',
      },
      {
        id: 'cutscenes', group: 'assets', label: 'Cutscenes', state: 'no-source',
        note: 'no cutscene source: the game repo holds no cutscene file or record; the story is carried by quest beats',
      },
    ],
    reason: 'The owner-approved plan (Floor Plan v2 baseline) shows Affixes as not in this genre and Cutscenes as having no source; no data derives either area, so this override adds them and keeps every derived area where it is.',
    by: BY,
  };
}

/* ------------------------------------------------------------ run */

export function buildSeed(proto = DEFAULT_PROTO, { gameRoot = DEFAULT_GAME_ROOT, dimensions = {}, only = STEPS } = {}) {
  const want = new Set(only);
  const survey = want.has('survey') ? surveyPlan(proto) : { copies: [], body: null };
  const media = want.has('media') ? mediaPlan(proto) : { copies: [], body: null };
  const ops = [
    want.has('lore') && { step: 'lore', op: 'setLore', body: lorePayload(proto) },
    want.has('survey') && { step: 'survey', op: 'setSurvey', body: survey.body },
    want.has('media') && { step: 'media', op: 'importAssets', body: media.body },
    want.has('economy') && { step: 'economy', op: 'setProduction', body: economyPayload(proto) },
    want.has('achievements') && { step: 'achievements', op: 'setProduction', body: achievementsPayload(gameRoot, dimensions) },
    want.has('structure') && { step: 'structure', op: 'setStructure', body: structurePayload() },
  ].filter(Boolean);
  return { copies: [...survey.copies, ...media.copies], ops };
}

function args(argv) {
  const a = { base: 'http://localhost:3001', proto: DEFAULT_PROTO, pofDir: defaultPofDir(), gameRoot: DEFAULT_GAME_ROOT, only: STEPS, apply: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--apply') a.apply = true;
    else if (k === '--base') a.base = argv[++i];
    else if (k === '--proto') a.proto = path.resolve(argv[++i]);
    else if (k === '--pof-dir') a.pofDir = path.resolve(argv[++i]);
    else if (k === '--game-root') a.gameRoot = path.resolve(argv[++i]);
    else if (k === '--only') {
      a.only = argv[++i].split(',').map((x) => x.trim()).filter(Boolean);
      const bad = a.only.filter((x) => !STEPS.includes(x));
      if (bad.length) throw new Error(`unknown step ${bad.join(', ')}: one of ${STEPS.join(', ')}`);
    }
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

async function liveDimensions(base) {
  const headers = process.env.POF_OPERATOR_TOKEN ? { Authorization: `Bearer ${process.env.POF_OPERATOR_TOKEN}` } : {};
  const r = await fetch(`${base}/api/games/${GAME}/status`, { headers });
  const j = await r.json().catch(() => null);
  if (!j?.success) throw new Error(`GET /api/games/${GAME}/status failed (${r.status}): ${j?.error ?? 'not JSON'}`);
  return j.data.dimensions ?? {};
}

async function main() {
  const a = args(process.argv.slice(2));
  const fromProto = a.only.filter((step) => ['lore', 'survey', 'media', 'economy'].includes(step));
  if (fromProto.length && !fs.existsSync(path.join(a.proto, 'data'))) {
    throw new Error(`no prototype data at ${a.proto} (it was never in git), so ${fromProto.join(', ')} can not be seeded. Name a copy with --proto, or run --only structure,achievements.`);
  }
  const needsLive = a.only.includes('economy') || a.only.includes('achievements');
  const dimensions = needsLive ? await liveDimensions(a.base) : {};
  const plan = buildSeed(a.proto, { gameRoot: a.gameRoot, dimensions, only: a.only });
  const missing = plan.copies.filter((c) => !fs.existsSync(c.src));
  if (missing.length) throw new Error(`${missing.length} source files are missing, first: ${missing[0].src}`);
  const bytes = plan.copies.reduce((n, c) => n + fs.statSync(c.src).size, 0);
  const body = (step) => plan.ops.find((o) => o.step === step)?.body;
  console.log(`${a.apply ? 'APPLY' : 'DRY RUN'} -> ${a.base} (game ${GAME}), steps ${a.only.join(', ')}, files into ${a.pofDir}`);
  if (plan.copies.length) console.log(`copy: ${plan.copies.length} files, ${(bytes / 1048576).toFixed(1)} MB (${plan.copies.filter((c) => c.rel.startsWith('survey/')).length} survey, ${plan.copies.filter((c) => c.rel.startsWith('media/')).length} media)`);
  const lore = body('lore');
  if (lore) console.log(`setLore: ${lore.characters.length} characters, ${lore.places.length} places, ${lore.timeline.length} events, ${lore.factions.length} factions, ${lore.threads.length} threads, ${lore.gaps.length} gaps`);
  const survey = body('survey');
  if (survey) console.log(`setSurvey: ${survey.items.length} captures over ${new Set(survey.items.map((i) => i.l1)).size} rows`);
  const media = body('media');
  if (media) {
    const byCat = {};
    for (const x of media.assets) byCat[x.category] = (byCat[x.category] ?? 0) + 1;
    console.log(`importAssets: ${media.assets.length} media assets (${Object.entries(byCat).map(([k, v]) => `${k} ${v}`).join(', ')})`);
  }
  const eco = body('economy');
  if (eco) {
    const problems = checkEconomy(eco, dimensions, a.gameRoot);
    console.log(`setProduction economy: ${eco.economy.length} items (${eco.economy.filter((e) => e.value !== undefined).length} with a stated value), quotes and values checked against the live decisions and the game repo: ${problems.length ? `${problems.length} PROBLEMS` : 'all hold'}`);
    if (problems.length) throw new Error(`economy items no longer match their sources:\n  ${problems.join('\n  ')}`);
  }
  const ach = body('achievements');
  if (ach) {
    const st = (k) => Object.entries(ach.achievements.items.reduce((m, x) => ({ ...m, [x.stages[k]]: (m[x.stages[k]] ?? 0) + 1 }), {})).map(([s, n]) => `${n} ${s}`).join(', ');
    console.log(`setProduction achievements: ${ach.achievements.items.length} (icon ${st('icon')}; implemented ${st('implemented')}); planned ${ach.achievements.planned?.value ?? 'not stated'}`);
  }
  const structure = body('structure');
  if (structure) console.log(`setStructure: ${structure.groups.length} groups, adds ${structure.areas.map((x) => `${x.id} (${x.state})`).join(', ')}`);
  if (!a.apply) { console.log('dry run: nothing copied, nothing written (add --apply)'); return; }
  for (const c of plan.copies) {
    const dst = path.join(a.pofDir, ...c.rel.split('/'));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(c.src, dst);
  }
  console.log(`copied ${plan.copies.length} files`);
  for (const { step, op, body: b } of plan.ops) console.log(step, op, JSON.stringify(await post(a.base, op, b)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
