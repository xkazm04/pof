// Server-only: the filesystem side of the "fast" pre-flight checks (config
// sanity + plugin WITH_EDITOR audit). Extracted from the preflight API route so
// the nightly-build runner can run the same gate unattended without an HTTP hop.
//
// The heavy build-verify (UBT spawn) deliberately stays in the route — a
// scheduled run is followed by a full cook that compiles anyway.

import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  checkConfigSanity,
  auditWithEditor,
  withEditorCheckResult,
  overallStatus,
  type PreflightCheckResult,
  type PreflightStatus,
  type SourceFile,
  type CookMapCheck,
} from './preflight';

async function readIfExists(p: string): Promise<string | null> {
  try {
    return await readFile(p, 'utf-8');
  } catch {
    return null;
  }
}

/** Module descriptor "Type" values that ship in a packaged build. */
const RUNTIME_MODULE_TYPES = new Set([
  'Runtime', 'RuntimeNoCommandlet', 'RuntimeAndProgram', 'CookedOnly', 'ServerOnly', 'ClientOnly',
]);

interface ModuleDescriptor { Name?: string; Type?: string }

/** Null when the descriptor is not JSON: unknown modules, not zero modules. */
function runtimeModuleNames(descriptorJson: string): string[] | null {
  try {
    const parsed = JSON.parse(descriptorJson) as { Modules?: ModuleDescriptor[] };
    const mods = Array.isArray(parsed.Modules) ? parsed.Modules : [];
    return mods
      .filter((m) => m.Name && (!m.Type || RUNTIME_MODULE_TYPES.has(m.Type)))
      .map((m) => m.Name as string);
  } catch {
    return null;
  }
}

const SKIP_DIRS = new Set(['Intermediate', 'Binaries', 'Saved', 'ThirdParty', 'DerivedDataCache', '.git']);
const MAX_AUDIT_FILES = 400;

/** What the audit read, and one line for each thing it could not read. */
interface AuditSources { files: SourceFile[]; unread: string[]; capped: boolean }

/** False when `dir` itself cannot be read. */
async function collectSources(dir: string, out: AuditSources): Promise<boolean> {
  let entries: import('node:fs').Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const entry of entries) {
    if (out.capped) return true;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      if (!(await collectSources(full, out))) out.unread.push(`${full} could not be read.`);
    } else if (/\.(h|hpp|cpp|inl)$/i.test(entry.name)) {
      if (out.files.length >= MAX_AUDIT_FILES) {
        out.capped = true;
        out.unread.push(`The audit stops at ${MAX_AUDIT_FILES} source files; the rest were not read.`);
        return true;
      }
      const content = await readIfExists(full);
      if (content !== null) out.files.push({ path: full, content });
      else out.unread.push(`${full} could not be read.`);
    }
  }
  return true;
}

async function gatherRuntimeSources(projectPath: string, projectName: string): Promise<AuditSources> {
  const out: AuditSources = { files: [], unread: [], capped: false };

  const uprojectJson = await readIfExists(path.join(projectPath, `${projectName}.uproject`));
  const projectModules = uprojectJson === null ? null : runtimeModuleNames(uprojectJson);
  if (projectModules === null) {
    out.unread.push(`${projectName}.uproject ${uprojectJson === null ? 'was not found' : 'is not valid JSON'}, so the project's own modules were not audited.`);
  }
  for (const mod of projectModules ?? []) {
    if (!(await collectSources(path.join(projectPath, 'Source', mod), out))) {
      out.unread.push(`Source/${mod} was not found, so the module ${mod} was not audited.`);
    }
  }

  const pluginsRoot = path.join(projectPath, 'Plugins');
  let pluginDirs: import('node:fs').Dirent[] = [];
  try {
    pluginDirs = await readdir(pluginsRoot, { withFileTypes: true });
  } catch {
    pluginDirs = [];
  }
  for (const p of pluginDirs) {
    if (!p.isDirectory()) continue;
    const pluginDir = path.join(pluginsRoot, p.name);
    let upluginPath: string | null = null;
    try {
      const inner = await readdir(pluginDir);
      const found = inner.find((f) => f.toLowerCase().endsWith('.uplugin'));
      if (found) upluginPath = path.join(pluginDir, found);
    } catch { /* skip */ }
    if (!upluginPath) continue;
    const upluginJson = await readIfExists(upluginPath);
    const pluginModules = upluginJson ? runtimeModuleNames(upluginJson) : null;
    if (pluginModules === null) {
      out.unread.push(`${upluginPath} could not be read, so that plugin was not audited.`);
      continue;
    }
    // A plugin module with no Source folder is a binary-only plugin: there is nothing to audit.
    for (const mod of pluginModules) await collectSources(path.join(pluginDir, 'Source', mod), out);
  }

  return out;
}

/** Does the `.umap` behind a `/Game/...` content path exist on disk? */
async function umapExists(projectPath: string, contentPath: string): Promise<boolean> {
  const rel = contentPath.trim().replace(/^\/Game\//, '').replace(/\..*$/, '');
  try {
    await stat(path.join(projectPath, 'Content', `${rel}.umap`));
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve the maps the cook will actually ship.
 *
 * `mapsToInclude` from the selected build profile is the authority — that is
 * the list UAT receives as `-map=A+B`. Only when the profile cooks "all maps"
 * (an empty list) is `GameDefaultMap` the concrete level worth checking, and
 * the result records which of the two it looked at.
 */
export async function resolveCookMaps(
  projectPath: string,
  defaultEngineIni: string | null,
  mapsToInclude: string[] | undefined,
): Promise<CookMapCheck> {
  const fromProfile = (mapsToInclude ?? []).map((m) => m.trim()).filter(Boolean);
  let source: CookMapCheck['source'] = 'profile';
  let candidates = fromProfile;

  if (candidates.length === 0) {
    source = 'game-default-map';
    const m = defaultEngineIni ? /GameDefaultMap=(.+)/.exec(defaultEngineIni) : null;
    const contentPath = m ? m[1].trim() : '';
    candidates = contentPath.startsWith('/Game/') ? [contentPath] : [];
  }
  if (candidates.length === 0) return { source: 'none', checked: [], missing: [] };

  const checked = candidates.filter((c) => c.startsWith('/Game/'));
  const unresolved = candidates.filter((c) => !c.startsWith('/Game/'));
  const missing: string[] = [];
  for (const c of checked) {
    if (!(await umapExists(projectPath, c))) missing.push(c);
  }
  return { source, checked, missing, ...(unresolved.length ? { unresolved } : {}) };
}

/**
 * Run the fast (no-spawn) pre-flight checks and return results + overall status.
 *
 * `mapsToInclude` is the selected profile's cook set; omitting it falls the map
 * check back to `GameDefaultMap` and the result says so.
 */
export async function runFastPreflight(
  projectPath: string,
  projectName: string,
  mapsToInclude?: string[],
): Promise<{ results: PreflightCheckResult[]; overall: PreflightStatus }> {
  const configDir = path.join(projectPath, 'Config');
  const [defaultGameIni, defaultEngineIni] = await Promise.all([
    readIfExists(path.join(configDir, 'DefaultGame.ini')),
    readIfExists(path.join(configDir, 'DefaultEngine.ini')),
  ]);
  const cookMaps = await resolveCookMaps(projectPath, defaultEngineIni, mapsToInclude);

  const config = checkConfigSanity({ defaultGameIni, defaultEngineIni, cookMaps });
  const sources = await gatherRuntimeSources(projectPath, projectName);
  const audit = withEditorCheckResult(auditWithEditor(sources.files), sources.unread);

  const results = [config, audit];
  return { results, overall: overallStatus(results) };
}
