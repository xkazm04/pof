import type Database from 'better-sqlite3';
import { z } from 'zod';
import { logDamaged, storedJson } from '@/lib/game-status/damaged';
import { RecordId } from '@/lib/game-status/recordShape';
import { listCollections, listGameRecords } from '@/lib/game-status/records';
import { checkRules, type RuleResult, type RuleWorld } from '@/lib/game-status/ruleCheck';
import { ruleCollections, RuleSchema, RULE_STATES, type Rule } from '@/lib/game-status/ruleShape';
import { appendHistory, byOf, refuse, run, touchMeta, type WriteOpts } from '@/lib/game-status/writes';
import { listPartSeriesRules, type StoredSeriesRule } from '@/lib/series/seriesRules';

const MAX_RULES = 500;
const SetSchema = z.strictObject({ rules: z.array(RuleSchema).min(1).max(200), by: z.string().optional() });
const RemoveSchema = z.strictObject({
  ids: z.array(RecordId).min(1).max(MAX_RULES),
  reason: z.string().trim().min(1).max(4000),
  by: z.string().optional(),
});

interface RuleRow {
  id: string; seq: number; body_json: string; by: string; created_at: string; updated_at: string; removed_at: string | null;
}

type RuleMeta = { by: string; createdAt: string; updatedAt: string };
type StoredGameRule = RuleMeta & (Rule & { unreadable?: never } | {
  id: string; title: string; unreadable: true;
});
export type StoredRule = StoredGameRule | StoredSeriesRule;

function needsCheck(rule: StoredRule): rule is StoredRule & Rule {
  return !rule.unreadable && !('departure' in rule && rule.departure);
}

export function listRules(db: Database.Database, gameId: string): StoredRule[] {
  const rows = db.prepare('SELECT * FROM gs_rules WHERE game_id = ? AND removed_at IS NULL ORDER BY seq').all(gameId) as RuleRow[];
  const local = rows.map((row): StoredGameRule => {
    const meta = { by: row.by, createdAt: row.created_at, updatedAt: row.updated_at };
    const body = storedJson(row.body_json);
    const parsed = body.ok ? RuleSchema.safeParse(body.value) : undefined;
    if (parsed?.success && parsed.data.id === row.id) return { ...parsed.data, ...meta };
    logDamaged(gameId, 'design rule', row.id, row.body_json);
    return { ...meta, id: row.id, title: row.id, unreadable: true };
  });
  return [...local, ...listPartSeriesRules(db, gameId)];
}

function checkStored(db: Database.Database, gameId: string, rules: StoredRule[]): RuleResult[] {
  const readable = rules.filter(needsCheck);
  const needed = new Set(readable.flatMap(ruleCollections));
  const collections = needed.size ? listCollections(db, gameId).filter((c) => needed.has(c.id))
    .map(({ id }) => ({ id, records: listGameRecords(db, gameId, id) })) : [];
  return checkListedRules(rules, { collections });
}

export function checkListedRules(rules: readonly StoredRule[], world: RuleWorld): RuleResult[] {
  const results = new Map(checkRules(rules.filter(needsCheck), world).map((r) => [r.rule, r]));
  return rules.map((rule) => {
    if ('departure' in rule && rule.departure) return {
      rule: rule.id, state: 'departed', checked: 0, broken: [], unknown: [], departure: rule.departure,
    };
    return results.get(rule.id) ?? {
      rule: rule.id, state: 'unknown', checked: 0, broken: [], unknown: [{ what: 'Poof could not read the stored rule' }],
    };
  });
}

export function seriesRuleBreaks(db: Database.Database, gameId: string): Map<string, string> {
  const rules = listPartSeriesRules(db, gameId).filter((rule) => !rule.unreadable && !rule.departure && rule.canon?.length);
  const results = checkStored(db, gameId, rules);
  const broken = new Map<string, string>();
  for (const [index, result] of results.entries()) {
    const rule = rules[index];
    if (result.state !== 'broken' || rule.unreadable) continue;
    for (const entry of rule.canon ?? []) if (!broken.has(entry)) broken.set(entry, `${rule.title}: ${result.broken[0].what}`);
  }
  return broken;
}

export function checkGameRules(db: Database.Database, gameId: string) {
  const rules = listRules(db, gameId);
  return { rules, results: checkStored(db, gameId, rules) };
}

export function ruleCounts(results: readonly RuleResult[]) {
  const counts = { holds: 0, broken: 0, unknown: 0, departed: 0 };
  for (const result of results) counts[result.state]++;
  return counts;
}

export function rulesRead(
  db: Database.Database, gameId: string,
  query: { state?: (typeof RULE_STATES)[number]; rule?: string; collection?: string; record?: string },
) {
  const all = listRules(db, gameId);
  if (query.rule && !all.some((rule) => rule.id === query.rule)) return undefined;
  const rules = all.filter((rule) =>
    (!query.rule || query.rule === rule.id) && (!query.collection || !rule.unreadable && rule.collection === query.collection));
  const results = checkStored(db, gameId, rules);
  const selected: StoredRule[] = [];
  const findings = results.flatMap((result, index) => {
    const rule = rules[index];
    let { broken, unknown, state } = result;
    if (query.collection) {
      if (rule.unreadable || rule.collection !== query.collection) return [];
      const applies = (f: RuleResult['broken'][number]) => f.id === query.record || f.records?.some(({ id }) => id === query.record);
      broken = broken.filter(applies);
      unknown = unknown.filter(applies);
      if (!broken.length && !unknown.length) return [];
      state = broken.length ? 'broken' : 'unknown';
    }
    if (query.state && query.state !== state) return [];
    selected.push(rule);
    if (query.rule) return [{ ...result, state, broken, unknown }];
    return [{
      ...result, state, broken: broken.slice(0, 20), unknown: unknown.slice(0, 20),
      more: { broken: Math.max(0, broken.length - 20), unknown: Math.max(0, unknown.length - 20) },
    }];
  });
  return { gameId, rules: selected, results: findings };
}

function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) refuse(parsed.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; '));
  return parsed.data;
}

export function setRules(gameId: string, input: unknown, opts: WriteOpts = {}) {
  return saveRules(gameId, input, opts, false);
}

export function setRulesAndCheck(gameId: string, input: unknown) {
  return saveRules(gameId, input, {}, true);
}

function saveRules(gameId: string, input: unknown, opts: WriteOpts, report: boolean) {
  return run(gameId, opts, (db, at) => {
    const { rules, by } = parse(SetSchema, input);
    const who = byOf(by);
    const ids = new Set(rules.map((r) => r.id));
    if (ids.size !== rules.length) refuse('rules contains a repeated id');
    const rows = db.prepare('SELECT * FROM gs_rules WHERE game_id = ? ORDER BY seq').all(gameId) as RuleRow[];
    const previous = new Map(rows.map((row) => [row.id, row]));
    const active = rows.filter((row) => !row.removed_at).length;
    const added = rules.filter((rule) => !previous.has(rule.id) || previous.get(rule.id)?.removed_at).length;
    const total = active + added;
    if (total > MAX_RULES) refuse(`A game can have at most ${MAX_RULES} rules`);
    let seq = rows.at(-1)?.seq ?? 0;
    let updated = 0;
    let unchanged = 0;
    const save = db.prepare(`INSERT INTO gs_rules (game_id, id, seq, body_json, by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(game_id, id) DO UPDATE SET
      body_json = excluded.body_json, by = excluded.by, updated_at = excluded.updated_at, removed_at = NULL, removed_why = NULL`);
    for (const rule of rules) {
      const row = previous.get(rule.id);
      const body = JSON.stringify(rule);
      if (row && !row.removed_at && row.body_json === body) {
        unchanged++;
        continue;
      }
      if (row && !row.removed_at) updated++;
      save.run(gameId, rule.id, row?.seq ?? ++seq, body, who, at, at);
    }
    const changed = added + updated > 0;
    if (changed) {
      touchMeta(db, gameId, at);
      appendHistory(db, gameId, at, { who, kind: 'rules-set', what: `Design rules: ${added} added and ${updated} updated (${total} now)` });
    }
    const known = new Set(listCollections(db, gameId).map((c) => c.id));
    const unknownCollections = [...new Set(rules.flatMap(ruleCollections))].filter((id) => !known.has(id));
    let came;
    if (report) {
      const { holds, broken, unknown } = ruleCounts(checkStored(db, gameId, rules.map((r) => ({ ...r, by: who, createdAt: at, updatedAt: at }))));
      came = { holds, broken, unknown };
    }
    return { changed, value: { added, updated, unchanged, total, ...(unknownCollections.length ? { unknownCollections } : {}), ...(came ? { came } : {}) } };
  });
}

export function removeRules(gameId: string, input: unknown, opts: WriteOpts = {}) {
  return run(gameId, opts, (db, at) => {
    const { ids, reason, by } = parse(RemoveSchema, input);
    if (new Set(ids).size !== ids.length) refuse('ids contains a repeated id');
    const who = byOf(by);
    const remove = db.prepare('UPDATE gs_rules SET removed_at = ?, removed_why = ? WHERE game_id = ? AND id = ? AND removed_at IS NULL');
    for (const id of ids) {
      if (!remove.run(at, reason, gameId, id).changes) refuse(`No design rule named "${id}"`, 404);
    }
    touchMeta(db, gameId, at);
    appendHistory(db, gameId, at, { who, kind: 'rules-removed', what: `Removed design rules ${ids.join(', ')}: ${reason}` });
    const { total } = db.prepare('SELECT count(*) AS total FROM gs_rules WHERE game_id = ? AND removed_at IS NULL').get(gameId) as { total: number };
    return { changed: true, value: { removed: ids.length, total } };
  });
}
