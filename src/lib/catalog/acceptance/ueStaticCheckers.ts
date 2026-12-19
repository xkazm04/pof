import type { AcceptanceResult } from './types';
import { serverModules } from '@/lib/server-node-modules';
import { resolveUeRoot, ueRootExists } from '@/lib/games/ueBinding';

/**
 * node:fs / node:path are SERVER-ONLY here, reached lazily through `serverModules()`
 * (`@/lib/server-node-modules`): this module is transitively imported by client components (the
 * lab shell side-effect-imports the pipeline registry barrel, and every pipeline file imports the
 * `cppSymbolExists` / `seedRowPresent` builders below for its `staticChecks`). The builders only RUN
 * server-side (the L3/L4 drain runner + the pipeline-artifacts API routes).
 *
 * `resolveUeRoot` / `ueRootExists` live in `@/lib/games/ueBinding` (the surviving engine-binding
 * home) and are re-exported here so existing importers keep resolving.
 */
export { resolveUeRoot, ueRootExists };

/** A UE-static checker is parameterised, then takes the UE project root. */
export type UeChecker = (ueRoot: string | null) => AcceptanceResult;

/**
 * Collect files ending in `ext`. An entry that cannot be stat'd or listed (a dangling link, a locked
 * file, an Intermediate junction) is SKIPPED and recorded in `skipped` - one bad entry costs that entry,
 * never the sweep - and the caller says so in its reason.
 */
function walk(dir: string, ext: string, skipped: string[], out: string[] = []): string[] {
  const { fs, path } = serverModules();
  if (!fs.existsSync(dir)) return out;
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    skipped.push(dir);
    return out;
  }
  for (const name of names) {
    const p = path.join(dir, name);
    try {
      if (fs.statSync(p).isDirectory()) walk(p, ext, skipped, out);
      else if (name.endsWith(ext)) out.push(p);
    } catch {
      skipped.push(p);
    }
  }
  return out;
}

/** Read one file, or record it as skipped when it cannot be read. */
function readOrSkip(f: string, skipped: string[]): string | null {
  try {
    return serverModules().fs.readFileSync(f, 'utf8');
  } catch {
    skipped.push(f);
    return null;
  }
}

/** Header text keyed by walked dir + ext, alive only inside {@link withHeaderCorpus} (one sweep). */
let activeCorpus: Map<string, { text: string; skipped: string[] }> | null = null;

/**
 * Run `fn` with ONE shared read of each walked source tree: inside it, `cppSymbolExists` tests the
 * joined text instead of re-walking and re-reading every header per call. Scoped to the call (the
 * cache is dropped in `finally`), never module-lifetime, so an edited header is seen by the next sweep.
 */
export function withHeaderCorpus<T>(fn: () => T): T {
  if (activeCorpus) return fn();
  activeCorpus = new Map();
  try {
    return fn();
  } finally {
    activeCorpus = null;
  }
}

function filesContain(root: string, subdir: string, ext: string, needle: RegExp): { found: boolean; skipped: string[] } {
  const { path } = serverModules();
  const dir = path.join(root, subdir);
  if (activeCorpus) {
    const key = `${dir}|${ext}`;
    let entry = activeCorpus.get(key);
    if (entry === undefined) {
      const skipped: string[] = [];
      const text = walk(dir, ext, skipped).map((f) => readOrSkip(f, skipped) ?? '').join('\n');
      entry = { text, skipped };
      activeCorpus.set(key, entry);
    }
    return { found: needle.test(entry.text), skipped: entry.skipped };
  }
  const skipped: string[] = [];
  const found = walk(dir, ext, skipped).some((f) => {
    const text = readOrSkip(f, skipped);
    return text !== null && needle.test(text);
  });
  return { found, skipped };
}

/** A name matched LITERALLY: a metacharacter in a row/symbol name must neither throw nor act as a wildcard. */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Best-effort: matches the symbol anywhere in a .h (incl. comments/forward-decls). Adequate for an "exists in source" L2 gate, not a semantic guarantee.
/** L2: the C++ class/struct symbol is declared somewhere in Source/. */
export function cppSymbolExists(symbol: string, label: string): UeChecker {
  return (ueRoot) => {
    const { fs } = serverModules();
    if (!ueRoot || !fs.existsSync(ueRoot)) return { label, tier: 'L2', status: 'deferred', detail: 'UE root unavailable', reason: 'UE root not found — static check skipped' };
    const { found, skipped } = filesContain(ueRoot, 'Source', '.h', new RegExp(`\\b${escapeRegExp(symbol)}\\b`));
    const unreadable = skipped.length ? ` (${skipped.length} unreadable entr${skipped.length === 1 ? 'y' : 'ies'} under Source/ skipped, e.g. ${skipped[0]})` : '';
    return found
      ? { label, tier: 'L2', status: 'pass', detail: `${symbol} declared in Source/` }
      : { label, tier: 'L2', status: 'deferred', detail: `${symbol} not in Source/`, reason: `${symbol} not found in UE Source${unreadable} — generate/commit C++ then re-check` };
  };
}

/** L2: a row name appears in a seed script under Content/Python. */
export function seedRowPresent(seedFile: string, rowName: string, label: string): UeChecker {
  return (ueRoot) => {
    const { fs, path } = serverModules();
    if (!ueRoot || !fs.existsSync(ueRoot)) return { label, tier: 'L2', status: 'deferred', detail: 'UE root unavailable', reason: 'UE root not found — static check skipped' };
    const filePath = path.join(ueRoot, 'Content', 'Python', seedFile);
    const found = fs.existsSync(filePath) && new RegExp(`["']${escapeRegExp(rowName)}["']`).test(fs.readFileSync(filePath, 'utf8'));
    return found
      ? { label, tier: 'L2', status: 'pass', detail: `${rowName} seeded in ${seedFile}` }
      : { label, tier: 'L2', status: 'deferred', detail: `${rowName} not in ${seedFile}`, reason: `${rowName} not found in ${seedFile}` };
  };
}

/** Run a step's declared L2 static checks against the UE root (server/CLI-side). */
export function runStaticChecks(checks: UeChecker[], ueRoot: string | null): AcceptanceResult[] {
  return checks.map((c) => runChecker(c, ueRoot));
}

/**
 * One checker, contained: a throw (a filesystem fault, a bad pattern) becomes a DEFERRED result naming
 * the error, so it costs that check rather than aborting the whole sweep. Never a pass or a fail:
 * a check that could not run proves nothing either way.
 */
export function runChecker(check: UeChecker, ueRoot: string | null): AcceptanceResult {
  try {
    return check(ueRoot);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { label: 'static check', tier: 'L2', status: 'deferred', detail: 'static check could not run', reason: `static check threw: ${msg}` };
  }
}
