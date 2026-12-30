#!/usr/bin/env node
/**
 * deletion-boundary.mjs - compute the boundary of a proposed deletion BEFORE it happens.
 *
 * Standard: software-engineering / dead-code / deletion-protocols - "the boundary is computed, never
 * assumed from a folder name". Three-plus sets, each with its predicate, and the detector keeps running
 * after the cleanup (`--dead` is today's dead code, re-runnable at any time).
 *
 * Usage (from the repo root; no npm script on purpose, package.json is shared):
 *   node scripts/deletion-boundary.mjs --delete "src/components/modules/**" [--delete "<glob>" ...] [--json out.json]
 *   node scripts/deletion-boundary.mjs --dead [--json out.json]
 * Options:
 *   --root <dir>   repo root to analyse (default: the parent of this script's folder)
 *   --max <n>      print at most n entries per set (default: all). --json always carries everything.
 *   --quiet        print only the counts.
 *
 * Graph
 *   Nodes: every src/**\/*.{ts,tsx,js,mjs,jsx,mts} plus the code files of the external trees
 *   (tools, scripts, plugins, standard, apps, e2e) and the repo-root config files.
 *   Edges: static import / export-from / import() / require() (via typescript's preProcessFile, so
 *   comments and strings never fake an edge) plus `new URL('<rel>', import.meta.url)` worker refs.
 *   Resolution: `@/` -> src/, relative specifiers, extension probing (.ts .tsx .js .mjs .jsx .mts .d.ts),
 *   `.js` specifiers mapped back to `.ts`, and `<dir>/index.*`.
 *
 * Roots (live entry points)
 *   - src/app Next.js convention files (page, layout, route, loading, error, not-found, template, default,
 *     global-error, sitemap, robots, manifest, icon, opengraph-image ...), src/instrumentation*, src/middleware,
 *     src/proxy - when NOT in the deletion set;
 *   - every external-tree file and repo-root config file (they are entry points in their own right), so any src
 *     file they import - and any src path they name as a string, e.g. `tsx src/lib/x.ts` - is live;
 *   - an API route inside the deletion set that a surviving, non-test file still references by URL
 *     (`/api/<p>`, `[x]` segments match any segment) is live: it is reported in still-reachable with its HTTP
 *     caller as the chain (pof-mcp calls the app only over HTTP). Its imports are not counted as surviving -
 *     the file is still going away; the report is the stop signal.
 *   Test files (src/__tests__/**, *.test.*, *.spec.*) are graph nodes but never roots and never HTTP callers.
 *
 * Exits 0 always (it is an instrument, not a gate). Output is sorted and deterministic.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const CODE_EXT = ['.ts', '.tsx', '.js', '.mjs', '.jsx', '.mts', '.cjs'];
const PROBE_EXT = ['.ts', '.tsx', '.js', '.mjs', '.jsx', '.mts', '.d.ts'];
const EXTERNAL_DIRS = ['tools', 'scripts', 'plugins', 'standard', 'apps', 'e2e'];
// Never source anywhere: dependency trees, VCS, framework output. Build-output names are skipped only in the external trees -
// under src/ a folder named `build` or `out` is source (src/app/api/ue5-bridge/build/route.ts).
const SKIP_ALWAYS = new Set(['node_modules', '.next', '.git', '.claude']);
const SKIP_EXTERNAL = new Set(['dist', 'build', 'out', '.turbo', 'coverage', 'target']);
const APP_ROOT_BASENAMES = new Set([
  'page', 'layout', 'route', 'loading', 'error', 'not-found', 'template', 'default', 'global-error',
  'global-not-found', 'forbidden', 'unauthorized', 'sitemap', 'robots', 'manifest', 'icon', 'apple-icon',
  'opengraph-image', 'twitter-image',
]);

export const PREDICATES = {
  stillReachable:
    'in the deletion set AND imported directly by a surviving file that is reachable from a live root without passing ' +
    'through the deletion set (or, for an API route, called over HTTP by a surviving non-test file) - deleting it breaks that importer',
  newlyUnreachable:
    'OUTSIDE the deletion set, reachable from the roots today, and reachable from no surviving root once the set is gone ' +
    '(transitive closure) - it becomes dead with the deletion',
  testsReferencing:
    'a test file (src/__tests__/**, *.test.*, *.spec.*) that imports a file in the deletion set or a newly-unreachable file',
  routesOrphaned:
    'an API route OUTSIDE the deletion set that has at least one non-test HTTP caller today and whose every caller is in the ' +
    'deletion set or newly-unreachable',
  stillReachableTransitive:
    'in the deletion set and reachable from a live root today when the walk may pass through the deletion set - live code ' +
    'that the still-reachable importers drag in (count only in text; full list in --json)',
  routesInSetStillCalled:
    'an API route INSIDE the deletion set whose URL is still referenced by a surviving non-test file (also listed in still-reachable)',
  dead: 'a non-test, non-.d.ts file under src/ reachable from no root today',
  routesWithoutCaller: 'an API route (a root by convention) whose URL no non-test file references - informational, routes stay roots',
};

// ---------- small helpers ----------
const toPosix = (p) => p.split(path.sep).join('/');

export function globToRegExp(glob) {
  let re = '';
  const g = toPosix(glob).replace(/^\.\//, '');
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        i++;
        if (g[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if ('\\^$+.()|{}[]'.includes(c)) re += '\\' + c;
    else re += c;
  }
  return new RegExp('^' + re + '$');
}

function walk(absDir, rootAbs, out, external) {
  let entries;
  try { entries = fs.readdirSync(absDir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.isSymbolicLink()) continue; // never follow junctions/links out of the tree
    const abs = path.join(absDir, e.name);
    if (e.isDirectory()) {
      if (SKIP_ALWAYS.has(e.name) || (external && SKIP_EXTERNAL.has(e.name))) continue;
      walk(abs, rootAbs, out, external);
    } else if (e.isFile() && CODE_EXT.includes(path.extname(e.name))) {
      out.push(toPosix(path.relative(rootAbs, abs)));
    }
  }
}

export const isTestFile = (rel) => rel.startsWith('src/__tests__/') || /\.(test|spec)\.[cm]?[jt]sx?$/.test(rel);
const isSrc = (rel) => rel.startsWith('src/');

function isConventionRoot(rel) {
  if (/^src\/(instrumentation[^/]*|middleware|proxy)\.[cm]?[jt]sx?$/.test(rel)) return true;
  if (!rel.startsWith('src/app/')) return false;
  const base = path.posix.basename(rel).replace(/\.[^.]+$/, '');
  return APP_ROOT_BASENAMES.has(base);
}

/** `src/app/api/a/[id]/(grp)/b/route.ts` -> ['api','a',':','b']; catch-all segments become '**'. */
export function routeSegments(rel) {
  const dir = path.posix.dirname(rel).replace(/^src\/app\//, '');
  return dir.split('/').filter((s) => s && !/^\(.*\)$/.test(s) && !s.startsWith('@')).map((s) => {
    if (/^\[\[?\.\.\./.test(s)) return '**';
    if (/^\[.*\]$/.test(s)) return ':';
    return s;
  });
}

const API_STR_RE = /\/api\/[A-Za-z0-9_\-./:$[\]{}]*/g;

/** Every `/api/...` URL literal in a source text, normalised to segments ('*' = template hole, trailing '...' = open prefix). */
export function apiUrlsIn(text) {
  const out = [];
  for (const m of text.matchAll(API_STR_RE)) {
    let s = m[0].replace(/\$\{[^}]*\}?/g, '\u0000');
    let open = false;
    if (s.endsWith('/') || s.endsWith('\u0000') || /\$$|\$\{$/.test(m[0])) open = true;
    s = s.replace(/[.:]+$/, '');
    const segs = s.split('/').filter(Boolean).map((x) => (x.includes('\u0000') ? '*' : x));
    // bare "/api", "/api/" or "/api/${x}" names no route - a generic fetch helper must not keep every route alive
    if (segs.length < 2 || segs[0] !== 'api' || segs[1] === '*') continue;
    out.push({ segs, open });
  }
  return out;
}

export function urlMatchesRoute(url, rsegs) {
  const { segs, open } = url;
  for (let i = 0; i < rsegs.length; i++) {
    const r = rsegs[i];
    if (r === '**') return segs.length >= i; // catch-all swallows the rest (optional or not: be generous)
    // The caller string is a prefix of the route. Counted as a call ON PURPOSE: URL bases are routinely held in a
    // constant and extended (`const URL = '/api/x/items'; fetch(`${URL}/${id}`)`), and a falsely-kept route costs
    // one missed orphan while a falsely-orphaned one invites deleting an endpoint that is still called.
    if (i >= segs.length) return true;
    const c = segs[i];
    if (c === '*' || r === ':') continue;
    if (c !== r) {
      // a hole glued to text (`/api/x-${id}`) - accept a literal prefix match on the last caller segment
      if (i === segs.length - 1 && open && r.startsWith(c)) return true;
      return false;
    }
  }
  return segs.length === rsegs.length || (segs.length > rsegs.length && segs.slice(rsegs.length).every((x) => x === '*'));
}

// ---------- graph ----------
export function buildGraph(rootAbs) {
  const files = [];
  walk(path.join(rootAbs, 'src'), rootAbs, files, false);
  for (const d of EXTERNAL_DIRS) walk(path.join(rootAbs, d), rootAbs, files, true);
  try {
    for (const e of fs.readdirSync(rootAbs, { withFileTypes: true })) {
      if (e.isFile() && CODE_EXT.includes(path.extname(e.name))) files.push(e.name);
    }
  } catch { /* empty root */ }
  files.sort();
  const fileSet = new Set(files);

  const probe = (baseRel) => {
    if (fileSet.has(baseRel)) return baseRel;
    const noJs = baseRel.replace(/\.(m?js|jsx)$/, '');
    for (const ext of PROBE_EXT) {
      if (fileSet.has(baseRel + ext)) return baseRel + ext;
      if (noJs !== baseRel && fileSet.has(noJs + ext)) return noJs + ext;
    }
    for (const ext of PROBE_EXT) if (fileSet.has(baseRel + '/index' + ext)) return baseRel + '/index' + ext;
    return null;
  };
  const resolve = (fromRel, spec) => {
    let base;
    if (spec.startsWith('@/')) base = 'src/' + spec.slice(2);
    else if (spec.startsWith('./') || spec.startsWith('../') || spec === '.' || spec === '..') {
      base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
    } else return null;
    if (base.startsWith('../')) return null;
    return probe(base.replace(/\/$/, ''));
  };

  const edges = new Map(); // rel -> sorted unique rel[]
  const texts = new Map();
  const srcPathRefs = new Map(); // external rel -> src files named as strings
  const SRC_PATH_RE = /(?:^|[^A-Za-z0-9_@/.-])((?:\.\/)?src\/[A-Za-z0-9_\-./[\]()]+?\.(?:tsx?|mjs|jsx?|mts))(?![A-Za-z0-9_])/g;
  const WORKER_RE = /new\s+URL\(\s*['"`]([^'"`]+)['"`]\s*,\s*import\.meta\.url\s*\)/g;
  for (const rel of files) {
    let text;
    try { text = fs.readFileSync(path.join(rootAbs, rel), 'utf8'); } catch { text = ''; }
    texts.set(rel, text);
    const specs = ts.preProcessFile(text, true, true).importedFiles.map((f) => f.fileName);
    for (const m of text.matchAll(WORKER_RE)) specs.push(m[1]);
    const out = new Set();
    for (const s of specs) {
      const r = resolve(rel, s);
      if (r && r !== rel) out.add(r);
    }
    edges.set(rel, [...out].sort());
    if (!isSrc(rel)) {
      const named = new Set();
      for (const m of text.matchAll(SRC_PATH_RE)) {
        const r = probe(m[1].replace(/^\.\//, ''));
        if (r) named.add(r);
      }
      if (named.size) srcPathRefs.set(rel, [...named].sort());
    }
  }

  const routeSegs = new Map();
  for (const file of files) {
    if (!/^src\/app\/.*\/route\.[cm]?[jt]sx?$/.test(file)) continue;
    const segments = routeSegments(file);
    if (segments[0] === 'api') routeSegs.set(file, segments);
  }
  const routes = [...routeSegs.keys()];
  // callers per route: non-test files (anywhere) whose text references the route URL; never the route itself
  const callers = new Map(routes.map((r) => [r, []]));
  for (const rel of files) {
    if (isTestFile(rel)) continue;
    const text = texts.get(rel);
    if (!text.includes('/api/')) continue;
    const urls = apiUrlsIn(text);
    if (!urls.length) continue;
    for (const r of routes) {
      if (r === rel) continue;
      const rs = routeSegs.get(r);
      if (urls.some((u) => urlMatchesRoute(u, rs))) callers.get(r).push(rel);
    }
  }
  return { files, edges, routes, routeSegs, callers, srcPathRefs };
}

// ---------- analysis ----------
function bfs(roots, edges, allowed) {
  const parent = new Map();
  const queue = [];
  for (const r of roots) if (allowed(r) && !parent.has(r)) { parent.set(r, null); queue.push(r); }
  for (let i = 0; i < queue.length; i++) {
    const n = queue[i];
    for (const m of edges.get(n) ?? []) {
      if (!parent.has(m) && allowed(m)) { parent.set(m, n); queue.push(m); }
    }
  }
  return parent;
}

function chainOf(parent, node) {
  const chain = [];
  for (let n = node; n != null; n = parent.get(n)) chain.push(n);
  return chain.reverse();
}

export function analyse(rootAbs, { deletes = [], dead = false } = {}) {
  const t0 = Date.now();
  const graph = buildGraph(rootAbs);
  const { files, edges, routes, callers, srcPathRefs } = graph;
  const res = deletes.map(globToRegExp);
  const D = new Set(files.filter((f) => isSrc(f) && res.some((re) => re.test(f))));
  const inD = (f) => D.has(f);

  const externalRoots = files.filter((f) => !isSrc(f));
  const namedSrc = [...new Set([...srcPathRefs.values()].flat())];
  const conventionRoots = files.filter(isConventionRoot);
  const allRoots = [...new Set([...conventionRoots, ...externalRoots, ...namedSrc])].sort();

  const before = bfs(allRoots, edges, () => true);
  const edgeCount = [...edges.values()].reduce((a, e) => a + e.length, 0);
  const meta = {
    root: toPosix(rootAbs), files: files.length, srcFiles: files.filter(isSrc).length, edges: edgeCount,
    roots: allRoots.length, routes: routes.length, deleteGlobs: deletes, deletionSetSize: D.size,
  };

  if (dead || !deletes.length) {
    const deadFiles = files.filter((f) => isSrc(f) && !isTestFile(f) && !f.endsWith('.d.ts') && !before.has(f));
    const routesWithoutCaller = routes.filter((r) => !isTestFile(r) && callers.get(r).length === 0);
    return {
      mode: 'dead', meta: { ...meta, ms: Date.now() - t0 }, predicates: { dead: PREDICATES.dead, routesWithoutCaller: PREDICATES.routesWithoutCaller },
      dead: deadFiles, routesWithoutCaller,
    };
  }

  const liveRoots = allRoots.filter((r) => !inD(r));
  // Every route outside D is already a root, so the surviving graph is a plain BFS that never enters D. A route
  // inside D that is still called over HTTP is NOT revived here (its file is going away): it is reported instead.
  const afterParent = bfs(liveRoots, edges, (f) => !inD(f));

  // 1. still-reachable: edges from the surviving reachable graph into D, plus HTTP-called routes in D
  const stillReachable = [];
  const seen = new Set();
  for (const n of [...afterParent.keys()].sort()) {
    for (const m of edges.get(n) ?? []) {
      if (inD(m) && !seen.has(m)) { seen.add(m); stillReachable.push({ file: m, via: 'import', chain: [...chainOf(afterParent, n), m] }); }
    }
  }
  const routesInSetStillCalled = [];
  for (const r of routes) {
    if (!inD(r)) continue;
    const live = callers.get(r).filter((c) => !inD(c) && (!isSrc(c) || afterParent.has(c)));
    if (!live.length) continue;
    routesInSetStillCalled.push({ route: r, url: '/' + graph.routeSegs.get(r).join('/'), callers: live });
    if (!seen.has(r)) {
      seen.add(r);
      const c = live[0];
      const head = isSrc(c) ? chainOf(afterParent, c) : [c];
      stillReachable.push({ file: r, via: 'http', chain: [...head, `=http=> ${r}`] });
    }
  }
  stillReachable.sort((a, b) => a.file.localeCompare(b.file));
  // Supplementary: everything in D that a live root reaches today when the walk MAY pass through D (the tendrils
  // above drag these in). Its size is how much of the set is live code today, not how many importers break.
  const throughD = bfs(liveRoots, edges, () => true);
  const stillReachableTransitive = files.filter((f) => inD(f) && throughD.has(f));

  // 2. newly-unreachable
  const newlyUnreachable = files.filter((f) => !inD(f) && before.has(f) && !afterParent.has(f));
  const NU = new Set(newlyUnreachable);

  // 3. tests-referencing
  const testsReferencing = [];
  for (const f of files) {
    if (!isTestFile(f)) continue;
    const hits = (edges.get(f) ?? []).filter((m) => D.has(m) || NU.has(m));
    if (hits.length) testsReferencing.push({ test: f, imports: hits });
  }

  // 4. routes-orphaned
  const routesOrphaned = [];
  for (const r of routes) {
    if (inD(r)) continue;
    const cs = callers.get(r);
    if (!cs.length) continue;
    if (cs.every((c) => D.has(c) || NU.has(c))) {
      routesOrphaned.push({ route: r, url: '/' + graph.routeSegs.get(r).join('/'), callersBefore: cs });
    }
  }

  return {
    mode: 'delete', meta: { ...meta, ms: Date.now() - t0 }, predicates: PREDICATES,
    stillReachable, stillReachableTransitive, newlyUnreachable, testsReferencing, routesOrphaned, routesInSetStillCalled,
  };
}

// ---------- CLI ----------
function parseArgs(argv) {
  const o = { deletes: [], dead: false, json: null, root: null, max: Infinity, quiet: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--delete') o.deletes.push(argv[++i]);
    else if (a === '--dead') o.dead = true;
    else if (a === '--json') o.json = argv[++i];
    else if (a === '--root') o.root = argv[++i];
    else if (a === '--max') o.max = Number(argv[++i]);
    else if (a === '--quiet') o.quiet = true;
    else if (a === '-h' || a === '--help') o.help = true;
  }
  return o;
}

function print(result, max, quiet) {
  const L = [];
  const m = result.meta;
  L.push(`deletion-boundary  mode=${result.mode}  files=${m.files} (src ${m.srcFiles})  edges=${m.edges}  roots=${m.roots}  api-routes=${m.routes}  ${m.ms} ms`);
  if (m.deleteGlobs.length) L.push(`deleting ${m.deletionSetSize} files: ${m.deleteGlobs.join('  ')}`);
  const section = (title, key, list, fmt) => {
    L.push('');
    L.push(`${title} (${list.length}) - ${result.predicates[key]}`);
    if (quiet) return;
    for (const x of list.slice(0, max)) L.push(...fmt(x));
    if (list.length > max) L.push(`  ... ${list.length - max} more (see --json)`);
  };
  if (result.mode === 'dead') {
    section('dead', 'dead', result.dead, (f) => [`  ${f}`]);
    section('routes-without-caller', 'routesWithoutCaller', result.routesWithoutCaller, (f) => [`  ${f}`]);
  } else {
    section('1. still-reachable', 'stillReachable', result.stillReachable, (x) => [`  ${x.file}  [${x.via}]`, `      ${x.chain.join(' -> ')}`]);
    L.push('');
    L.push(`   still-reachable, transitive (${result.stillReachableTransitive.length}) - ${result.predicates.stillReachableTransitive}`);
    section('2. newly-unreachable', 'newlyUnreachable', result.newlyUnreachable, (f) => [`  ${f}`]);
    section('3. tests-referencing', 'testsReferencing', result.testsReferencing, (x) => [`  ${x.test}`, ...x.imports.map((i) => `      -> ${i}`)]);
    section('4. routes-orphaned', 'routesOrphaned', result.routesOrphaned, (x) => [`  ${x.route}  ${x.url}  callers-before: ${x.callersBefore.join(', ')}`]);
    section('   routes in the deletion set still called', 'routesInSetStillCalled', result.routesInSetStillCalled, (x) => [`  ${x.route}  ${x.url}  callers: ${x.callers.join(', ')}`]);
  }
  process.stdout.write(L.join('\n') + '\n');
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const o = parseArgs(process.argv.slice(2));
  if (o.help || (!o.dead && !o.deletes.length)) {
    process.stdout.write('usage: node scripts/deletion-boundary.mjs (--dead | --delete "<glob>" [--delete ...]) [--json out.json] [--root dir] [--max n] [--quiet]\n');
    process.exit(0);
  }
  const rootAbs = path.resolve(o.root ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  const result = analyse(rootAbs, { deletes: o.dead ? [] : o.deletes, dead: o.dead });
  print(result, o.max, o.quiet);
  if (o.json) fs.writeFileSync(o.json, JSON.stringify(result, null, 2) + '\n');
  process.exit(0);
}
