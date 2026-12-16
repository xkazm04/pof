/**
 * Know-how packs on disk: `<root>/frameworks/<id>/framework.json`, one `pof.framework/1` each.
 *
 * A pack loads only when the contracts package accepts it AND every rule that names a check names
 * one the registry has, for the pack's engine. A pack whose proof points at nothing is refused
 * whole, never loaded with the rule quietly dropped. Nothing here throws: every outcome is the
 * contracts package's `ParseResult`.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FRAMEWORK_FILE, Slug, parseFrameworkPack, type FrameworkPack, type ParseIssue, type ParseResult } from '@pof-std/contracts';
import { getCheck } from './checks/registry.ts';

/** `standard/knowhow/`, resolved from this file. */
export const DEFAULT_KNOWHOW_ROOT = fileURLToPath(new URL('../../../knowhow/', import.meta.url));
export const FRAMEWORKS_DIR = 'frameworks';
export const PROPOSALS_DIR = 'proposals';

export function frameworkPath(id: string, root: string = DEFAULT_KNOWHOW_ROOT): string {
  return join(root, FRAMEWORKS_DIR, id, FRAMEWORK_FILE);
}

/** Issues for rules whose `check` the registry lacks, or that does not apply to the pack's engine. */
export function checkIssues(pack: FrameworkPack): ParseIssue[] {
  const issues: ParseIssue[] = [];
  pack.rules.forEach((rule, i) => {
    if (rule.check === undefined) return;
    const check = getCheck(rule.check);
    if (check === undefined) {
      issues.push({ path: `rules.${i}.check`, message: `unknown check ${JSON.stringify(rule.check)}: the registry has no such check` });
    } else if (!check.appliesTo.includes(pack.engine)) {
      issues.push({ path: `rules.${i}.check`, message: `check ${JSON.stringify(rule.check)} does not apply to engine ${JSON.stringify(pack.engine)}` });
    }
  });
  return issues;
}

/** `pof.framework/1` plus the registry: the full test a pack must pass to load. */
export function validateFrameworkPack(input: unknown): ParseResult<FrameworkPack> {
  const parsed = parseFrameworkPack(input);
  if (!parsed.ok) return parsed;
  const issues = checkIssues(parsed.value);
  return issues.length > 0 ? { ok: false, issues } : parsed;
}

/** Read and validate one pack. The file's `id` must be the folder's name. */
export function loadFramework(id: string, root: string = DEFAULT_KNOWHOW_ROOT): ParseResult<FrameworkPack> {
  if (!Slug.safeParse(id).success) return { ok: false, issues: [{ path: '', message: `framework id ${JSON.stringify(id)} is not a slug` }] };
  const file = frameworkPath(id, root);
  if (!existsSync(file)) return { ok: false, issues: [{ path: '', message: `no ${FRAMEWORK_FILE} for framework ${JSON.stringify(id)}` }] };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return { ok: false, issues: [{ path: '', message: `${FRAMEWORK_FILE} of ${JSON.stringify(id)} is not readable JSON: ${(e as Error).message}` }] };
  }
  const result = validateFrameworkPack(raw);
  if (!result.ok) return result;
  if (result.value.id !== id) {
    return { ok: false, issues: [{ path: 'id', message: `pack id ${JSON.stringify(result.value.id)} does not match its folder ${JSON.stringify(id)}` }] };
  }
  return result;
}

/** The ids of every folder under `<root>/frameworks/` that holds a framework.json, sorted. Unvalidated. */
export function listFrameworks(root: string = DEFAULT_KNOWHOW_ROOT): string[] {
  const dir = join(root, FRAMEWORKS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => statSync(join(dir, name)).isDirectory() && existsSync(join(dir, name, FRAMEWORK_FILE)))
    .sort();
}
