#!/usr/bin/env node
/**
 * Seed a Decision Studio exploration from a folder of variant subfolders, through the app's HTTP API (so it exercises
 * the routes the agent uses).
 *
 *   node scripts/decision-studio/import-spike.mjs <gameId> <dimension> <srcDir> --question "..." [--direction "..."]
 *        [--kind spike|image|text] [--blind] [--exploration <ex-id>] [--origin http://127.0.0.1:3001] [--dry-run]
 *
 * <srcDir> holds one subfolder per variant, in name order (A, B, ... in the Hall). Each subfolder has an `index.html`
 * (a spike) and an optional `summary.md`: its first non-empty line (a leading `#` is dropped) is the variant's
 * one-line summary, the rest its body. Without summary.md the summary is the subfolder's name.
 *
 * Steps: POST .../studio/explorations { dimension, question } (or reuse --exploration), then
 * POST .../studio/explorations/<id>/rounds { direction, variants: [{ kind, summary, body?, copyFrom: [<subfolder>] }] }.
 * The server copies each subfolder (no node_modules/.git/links) into the round folder; <srcDir> must be inside the
 * game's folder or the Studio file area. Origin: --origin, else POF_APP_ORIGIN, else PORT, else http://127.0.0.1:3001.
 * POF_OPERATOR_TOKEN, when set, is sent as x-operator-token.
 */
import fs from 'node:fs';
import path from 'node:path';

/**
 * The Hall opened on one decision: the same grammar as `hallUrl` in `src/lib/decision-studio/urls.ts` (this script
 * runs under plain node and cannot resolve the app's `@/` imports). `/` and `:` stay readable in `at`.
 */
const hallUrl = (gameId, dimension) =>
  `/layout?v=cockpit&g=${encodeURIComponent(gameId)}&at=hall/decision:${encodeURIComponent(`${gameId}:${dimension}`).replace(/%3A/gi, ':').replace(/%2F/gi, '/')}`;

function parseArgs(argv) {
  const pos = [];
  const opts = { kind: 'spike', blind: false, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--question') opts.question = next();
    else if (a === '--direction') opts.direction = next();
    else if (a === '--kind') opts.kind = next();
    else if (a === '--blind') opts.blind = true;
    else if (a === '--exploration') opts.exploration = next();
    else if (a === '--origin') opts.origin = next();
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else pos.push(a);
  }
  if (pos.length !== 3) throw new Error('usage: import-spike.mjs <gameId> <dimension> <srcDir> --question "..."');
  const [gameId, dimension, srcDir] = pos;
  if (!opts.question && !opts.exploration) throw new Error('--question is required (or --exploration <id> to add to an open one)');
  if (!['spike', 'image', 'text'].includes(opts.kind)) throw new Error('--kind must be spike, image or text');
  return { gameId, dimension, srcDir: path.resolve(srcDir), ...opts };
}

function readVariant(dir, name, kind) {
  const summaryFile = path.join(dir, 'summary.md');
  let summary = name;
  let body;
  if (fs.existsSync(summaryFile)) {
    const lines = fs.readFileSync(summaryFile, 'utf8').split(/\r?\n/);
    const first = lines.findIndex((l) => l.trim());
    if (first >= 0) {
      summary = lines[first].replace(/^#+\s*/, '').trim();
      const rest = lines.slice(first + 1).join('\n').trim();
      if (rest) body = rest;
    }
  }
  if (kind === 'spike' && !fs.existsSync(path.join(dir, 'index.html'))) throw new Error(`${dir} has no index.html`);
  return { kind, summary, ...(body ? { body } : {}), copyFrom: [dir] };
}

function originOf(opts) {
  if (opts.origin) return opts.origin.replace(/\/$/, '');
  if (process.env.POF_APP_ORIGIN) return process.env.POF_APP_ORIGIN.replace(/\/$/, '');
  if (process.env.PORT) return `http://127.0.0.1:${process.env.PORT}`;
  return 'http://127.0.0.1:3001';
}

async function post(origin, url, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.POF_OPERATOR_TOKEN) headers['x-operator-token'] = process.env.POF_OPERATOR_TOKEN;
  const res = await fetch(`${origin}${url}`, { method: 'POST', headers, body: JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(`POST ${url} -> ${res.status}: ${json?.error ?? 'no envelope'}`);
  return json.data;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(o.srcDir) || !fs.statSync(o.srcDir).isDirectory()) throw new Error(`${o.srcDir} is not a folder`);
  const subs = fs.readdirSync(o.srcDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules')
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b));
  if (subs.length === 0) throw new Error(`${o.srcDir} has no variant subfolders`);
  if (subs.length > 8) throw new Error(`${o.srcDir} has ${subs.length} subfolders; a round holds at most 8`);
  const variants = subs.map((name) => readVariant(path.join(o.srcDir, name), name, o.kind));
  const direction = o.direction ?? `Imported from ${path.basename(o.srcDir)}`;
  const origin = originOf(o);
  const base = `/api/games/${o.gameId}/studio`;

  if (o.dryRun) {
    process.stdout.write(`${JSON.stringify({ origin, gameId: o.gameId, dimension: o.dimension, question: o.question, direction, variants }, null, 2)}\n`);
    return;
  }
  let explorationId = o.exploration;
  if (!explorationId) {
    const opened = await post(origin, `${base}/explorations`, { dimension: o.dimension, question: o.question });
    explorationId = opened.exploration.id;
    process.stdout.write(`opened ${explorationId} (${o.dimension})\n`);
  }
  const r = await post(origin, `${base}/explorations/${encodeURIComponent(explorationId)}/rounds`, { direction, blind: o.blind, variants });
  const round = r.exploration.rounds.at(-1);
  process.stdout.write(`round ${round.n} (${round.id}): ${round.variants.map((v) => `${v.label} "${v.summary}" [${(v.files ?? []).length} files]`).join(', ')}\n`);
  // The owner answers in the Floor Plan's Hall (the /decide page was deleted 2026-12-21).
  process.stdout.write(`open ${origin}${hallUrl(o.gameId, o.dimension)}\n`);
}

main().catch((e) => {
  process.stderr.write(`import-spike: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
