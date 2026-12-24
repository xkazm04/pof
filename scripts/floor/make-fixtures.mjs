#!/usr/bin/env node
/**
 * make-fixtures - the Floor Plan v2 read-model fixtures (port WP0), generated from the owner-approved prototype's
 * staged data, so the UI packages build against real shapes before the server exists.
 *
 *   node scripts/floor/make-fixtures.mjs [--from <prototype data dir>]
 *
 * The source was never in git and may be gone (`--from` names a copy). Writes, for rtai,
 * castra-clausa and pof, `src/lib/floor/fixtures/<game>.json` = `{ l0, l1[], l2: { index, pages[] }, lore?, hall,
 * survey? }` plus `fixtures/themes/rtai.theme.json` (`pof.theme/1`, from the prototype's `app/themes.js`).
 *
 * Trimmed to what tests and the first UI builds need: every L0 area (the structure is the product), up to 8 rows per
 * collection (`total` keeps the real count), a few L2 pages per kind, a slice of lore and of the Hall. No media
 * binaries: media stay paths. Conversions, all mechanical: `null` keys are omitted (absent-value convention), the
 * Hall figure gains its `state`, the economy items and the economy/achievement L2 pages are derived exactly as the
 * prototype's `story.js` did at load. `src/__tests__/lib/floor/fixtures.test.ts` validates every file against the
 * read-model schemas. Deterministic: the same source gives byte-identical files.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const fromArg = process.argv.indexOf('--from');
const DATA = fromArg > 0 ? path.resolve(process.argv[fromArg + 1]) : path.join(ROOT, '.contest', 'prototypes', 'floorplan-v2-baseline', 'data');
const APP = path.join(DATA, '..', 'app');
if (!fs.existsSync(DATA)) {
  console.error(`make-fixtures: no prototype data at ${DATA}. It was never in git; the fixtures in src/lib/floor/fixtures are the copy that is left. Pass --from <folder> if you have it.`);
  process.exit(1);
}
const OUT = path.join(ROOT, 'src', 'lib', 'floor', 'fixtures');
const GAMES = ['rtai', 'castra-clausa', 'pof'];
const MAX_ROWS = 8;

const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
/** Omit every null (and drop null array members): an unknown value is an absent key. */
const strip = (v) => Array.isArray(v) ? v.filter((x) => x !== null).map(strip)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, strip(x)])) : v;
const take = (a, n) => (Array.isArray(a) ? a.slice(0, n) : a);
const omit = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

const L0 = read('l0.json');
const L1 = read('l1.json');
const L2 = read('l2.json');
const LORE = read('lore.json');
const HALL = read('hall.json');
const SURVEY = JSON.parse(fs.readFileSync(path.join(DATA, 'l2media', 'rtai', 'survey', 'survey.js'), 'utf8').replace(/^[^=]*=\s*/, '').replace(/;\s*$/, ''));

/* ------------------------------------------------------------ L0 */
function l0Of(g) {
  const game = L0.games[g];
  const areas = game.nodes.map((n) => {
    const a = { ...n, metrics: n.metrics || [] };
    for (const k of ['items', 'roster']) if (a[k]) a[k] = take(a[k], 6);
    return a;
  });
  const used = new Set(areas.flatMap((a) => [...(a.items || []), ...(a.roster || [])].map((x) => x.image).filter(Boolean)));
  const images = Object.fromEntries(Object.entries(L0.images).filter(([k]) => k.startsWith(g + ':') && used.has(k.slice(g.length + 1))).map(([k, v]) => [k.slice(g.length + 1), v]));
  const pd = game.hall.pendingDecisions;
  return strip({
    gameId: g, asOf: L0.asOf, meta: game.meta,
    groups: L0.groups.map((x, order) => ({ ...x, order })),
    areas,
    hall: { pendingDecisions: pd.value == null ? pd : { state: 'measured', ...pd }, workingAgents: game.hall.workingAgents },
    structure: { source: 'derived' },
    readiness: game.readiness, blockers: game.blockers, decisionAreas: game.decisionAreas,
    images: Object.keys(images).length ? images : undefined,
  });
}

/* ------------------------------------------------------------ L1 (+ economy items, story.js:71-88) */
const L1_PICK = {
  rtai: ['characters', 'weapons', 'districts', 'boss-arenas', 'acts', 'quests', 'enemies', 'abilities', 'achievements', 'dialogue', 'economy', 'tech'],
  'castra-clausa': ['characters', 'arena', 'acts', 'effects', 'vision'],
  pof: ['items', 'bestiary', 'spellbook', 'characters', 'quests', 'achievements', 'codex', 'vfx', 'zone-map', 'economy', 'llm-cost'],
};
const ECO = { faucet: 'source', converter: 'converter', sink: 'sink' };
function economyItems(c) {
  const cards = (c.cards || []).map((r, i) => ({ key: 'decision:' + (r.key || i), rowId: 'c' + i, kind: 'decision', name: r.title, state: r.state, value: r.body, question: r.question, decision: r.key, source: r.source }));
  const rows = c.rows.map((r) => {
    const pofRow = r.type != null;
    const value = r.value != null ? r.value : pofRow && r.baseAmount != null ? `${r.baseAmount} base · ${r.perHour}/h` : null;
    return { key: r.id, rowId: r.id, kind: r.ecoKind || ECO[r.type] || 'flow', name: r.name, state: r.state || 'unknown', value, decision: r.decision, source: r.source || c.source };
  });
  return strip([...cards, ...rows]);
}
function l1Of(g) {
  return L1_PICK[g].filter((n) => L1.collections[g][n]).map((node) => {
    const c = L1.collections[g][node];
    const out = { gameId: g, node, ...c, rows: take(c.rows, MAX_ROWS), total: c.rows.length };
    if (node === 'economy') out.economy = economyItems(c);
    for (const k of ['facts', 'cards']) if (out[k]) out[k] = take(out[k], 6);
    return strip(out);
  });
}

/* ------------------------------------------------------------ L2 (+ economy and achievement pages, story.js:89-108) */
const PER_KIND = 2;
const trimStage = (s) => ({ ...s, media: take(s.media, 3), bullets: take(s.bullets, 3) });
function l2Of(g, l1) {
  const db = L2.games[g];
  const pages = [];
  for (const [kind, entries] of Object.entries(db)) {
    if (kind === 'zoneMaps') continue;
    const keys = Object.keys(entries);
    const chosen = kind === 'zone' && g === 'rtai' ? keys.filter((k) => SURVEY.items.some((s) => s.l1 === k)).slice(0, PER_KIND) : keys.slice(0, PER_KIND);
    for (const key of chosen) {
      const item = { ...entries[key] };
      if (item.pipeline) item.pipeline = item.pipeline.map(trimStage);
      if (item.kind === 'questmap') { item.nodes = take(item.nodes, 12); const ids = new Set(item.nodes.map((n) => n.id)); item.edges = item.edges.filter((e) => ids.has(e.from) && (ids.has(e.to) || e.external)); if (item.unlinked) item.unlinked = item.unlinked.filter((u) => ids.has(u)); }
      if (item.kind === 'zone' && g === 'rtai') {
        const sv = SURVEY.items.filter((s) => s.l1 === item.l1?.id).map(({ file, ...s }) => ({ ...s, file: file.replace(/^l2media\/rtai\//, '') }));
        if (sv.length) item.survey = sv;
      }
      pages.push({ gameId: g, key, item });
    }
  }
  const eco = L1.collections[g]?.economy;
  if (eco) for (const it of economyItems(eco).slice(0, PER_KIND)) {
    const record = it.rowId.startsWith('c') && !eco.rows.some((r) => r.id === it.rowId) ? eco.cards[Number(it.rowId.slice(1))] : eco.rows.find((r) => r.id === it.rowId);
    pages.push({ gameId: g, key: it.key, item: { kind: 'economy', l1: { node: 'economy', id: it.rowId, name: it.name }, title: it.name, item: it.kind, record, sources: [it.source, ...(record.valueSource ? [record.valueSource] : [])] } });
  }
  const ach = L1.collections[g]?.achievements;
  if (ach) for (const r of ach.rows.slice(0, PER_KIND)) pages.push({ gameId: g, key: r.id, item: { kind: 'achievement', l1: { node: 'achievements', id: r.id, name: r.name }, title: r.name, record: r, sources: [ach.source] } });
  // The index lists only pages this fixture carries, for rows this fixture carries.
  const rows = new Set(l1.flatMap((c) => c.rows.map((r) => `${c.node}/${r.id}`)));
  const index = {};
  for (const p of pages) {
    const ref = p.item.l1;
    if (!ref || !rows.has(`${ref.node}/${ref.id}`)) continue;
    ((index[ref.node] ||= {})[ref.id] ||= []).push({ kind: p.item.kind, key: p.key });
  }
  return strip({ index, pages });
}

/* ------------------------------------------------------------ lore (rtai only) */
function loreOf(g) {
  if (LORE.game !== g) return undefined;
  const rest = omit(LORE, ['schema', 'filesRead']);
  return strip({
    format: 'pof.lore/1', ...rest,
    characters: take(rest.characters, 6), places: take(rest.places, 4), timeline: take(rest.timeline, 8),
    factions: take(rest.factions, 3), threads: take(rest.threads, 3), gaps: take(rest.gaps, 4), sources: take(rest.sources, 6),
    excludedStatusBeats: take(rest.excludedStatusBeats, 3), consultedNotCited: take(rest.consultedNotCited, 3),
  });
}

/* ------------------------------------------------------------ the Hall */
function hallOf(g) {
  const of = (a) => a.filter((x) => x.game === g);
  const decisions = of(HALL.decisions);
  const pickD = [...decisions.filter((d) => d.options.length).slice(0, 3), ...decisions.filter((d) => !d.options.length).slice(0, 3)];
  const explorations = of(HALL.explorations).slice(0, 2).map((e) => ({ ...e, rounds: take(e.rounds, 2).map((r) => ({ ...r, variants: take(r.variants, 3) })) }));
  const voice = ['picked', 'temp', 'open'].flatMap((s) => of(HALL.voice).filter((v) => v.state === s).slice(0, 1))
    .map((v) => ({ ...v, rounds: take(v.rounds, 1).map((r) => ({ ...r, candidates: take(r.candidates, 3) })), inGame: v.inGame && { ...v.inGame, lines: take(v.inGame.lines, 2) } }));
  const ops = of(HALL.operations);
  const operations = [...new Set(ops.map((o) => o.kind))].flatMap((k) => ops.filter((o) => o.kind === k).slice(0, 2))
    .map((o) => (o.failing ? { ...o, failing: take(o.failing, 3) } : o));
  const items = [...pickD, ...explorations, ...voice, ...operations];
  const used = new Set(items.flatMap((x) => x.src || []));
  return strip({
    gameId: g, asOf: HALL.asOf, game: HALL.games[g], areas: HALL.areas, decisionStates: HALL.decisionStates,
    decisions: pickD.map((d) => ({ ...d, history: take(d.history, 3) })), explorations, voice, operations,
    agents: { measured: HALL.agents.measured[g], demo: HALL.agents.demo.filter((a) => a.game === g).map((a) => omit(a, ['game'])) },
    sources: Object.fromEntries(Object.entries(HALL.sources).filter(([k]) => used.has(k))),
  });
}

/* ------------------------------------------------------------ the RTAI theme (pof.theme/1) */
function prototypeThemes() {
  const el = { style: { setProperty() {} }, dataset: {} };
  const sandbox = { window: {}, document: { documentElement: el, readyState: 'complete', body: null, images: [], addEventListener() {}, querySelector: () => null } };
  vm.runInNewContext(fs.readFileSync(path.join(APP, 'themes.js'), 'utf8'), sandbox);
  return sandbox.window.PoofThemes.THEMES;
}
function rtaiTheme() {
  const t = prototypeThemes().rtai;
  return { schema: 'pof.theme/1', extends: 'universal', label: t.label, tokens: t.tokens, art: { set: t.art.set, keys: t.art.keys, dir: 'art/rtai' } };
}

/* ------------------------------------------------------------ write */
const write = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 1) + '\n');
  return path.relative(ROOT, file).replace(/\\/g, '/');
};
const written = [];
for (const g of GAMES) {
  const l1 = l1Of(g);
  const doc = { source: `prototype floorplan-v2-baseline data, staged ${L0.asOf}; trimmed by scripts/floor/make-fixtures.mjs`, l0: l0Of(g), l1, l2: l2Of(g, l1), lore: loreOf(g), hall: hallOf(g) };
  if (g === 'rtai') doc.survey = { format: 'pof.survey/1', items: SURVEY.items.slice(0, 4).map(({ file, ...s }) => ({ ...s, file: file.replace(/^l2media\/rtai\//, '') })) };
  written.push(write(path.join(OUT, `${g}.json`), strip(doc)));
}
written.push(write(path.join(OUT, 'themes', 'rtai.theme.json'), rtaiTheme()));
for (const f of written) process.stdout.write(`wrote ${f} (${fs.statSync(path.join(ROOT, f)).size} bytes)\n`);
