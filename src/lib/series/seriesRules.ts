/** Server-only storage for rules shared by a series. */
import type Database from 'better-sqlite3';
import { logDamaged, storedJson } from '@/lib/game-status/damaged';
import {
  DepartRuleSchema, SeriesRuleSchema, SetSeriesRulesSchema, seriesRuleReadId,
  type RuleDeparture, type SeriesRule, type SetSeriesRulesResult,
} from '@/lib/game-status/ruleShape';
import { appendHistory, byOf, refuse, run, touchMeta, type WriteOpts, type WriteResult } from '@/lib/game-status/writes';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { publishSeriesStatusChanged } from '@/lib/game-status/events';
import { getSeries, seriesForGame } from '@/lib/series/seriesDb';
import { SeriesId } from '@/lib/series/seriesShape';

export type StoredSeriesRule = {
  id: string; title: string; series: string; seriesRule: string;
  by: string; createdAt: string; updatedAt: string; departure?: RuleDeparture;
} & (SeriesRule & { unreadable?: never } | { unreadable: true });

interface RuleRow {
  id: string; since: string; seq: number; body_json: string;
  by: string; created_at: string; updated_at: string;
}

export function setSeriesRules(seriesId: string, input: unknown, opts: WriteOpts = {}): WriteResult<SetSeriesRulesResult> {
  if (!SeriesId.safeParse(seriesId).success) return { ok: false, error: 'Invalid series id', status: 400 };
  const parsed = SetSeriesRulesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: issues(parsed.error), status: 400 };
  const db = opts.db ?? getStatusDb();
  const nested = db.inTransaction;
  const now = opts.now ?? new Date();
  let notify: string[] = [];
  const result = run('series', { ...opts, db, now }, (db, at) => {
    const series = getSeries(db, seriesId);
    if (!series) refuse('Unknown series', 404);
    const { rules, by } = parsed.data;
    const who = byOf(by);
    if (new Set(rules.map((rule) => rule.id)).size !== rules.length) refuse('rules contains a repeated id');
    const parts = new Set(series.parts.map((part) => part.game));
    for (const rule of rules) if (!parts.has(rule.since)) refuse(`since must name a part of this series: "${rule.since}"`);
    const rows = ruleRows(db, seriesId);
    const previous = new Map(rows.map((row) => [row.id, row]));
    const added = rules.filter(({ id }) => !previous.has(id)).length;
    const total = rows.length + added;
    if (total > 500) refuse('A series can have at most 500 rules');
    let updated = 0, unchanged = 0, seq = rows.at(-1)?.seq ?? 0;
    const save = db.prepare(`INSERT INTO gs_series_rules (series_id, id, since, seq, body_json, by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(series_id, id) DO UPDATE SET
      since = excluded.since, body_json = excluded.body_json, by = excluded.by, updated_at = excluded.updated_at`);
    for (const rule of rules) {
      const row = previous.get(rule.id);
      const body = JSON.stringify(rule);
      if (row?.body_json === body) {
        unchanged++;
        continue;
      }
      if (row) updated++;
      save.run(seriesId, rule.id, rule.since, row?.seq ?? ++seq, body, who, at, at);
    }
    if (added + updated > 0) notify = series.parts.map((part) => part.game);
    return { changed: false, value: { added, updated, unchanged, total } };
  }, true);
  if (result.ok && !nested && notify.length) publishSeriesStatusChanged(seriesId, notify, now.toISOString());
  return result;
}

function issues(error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] }) {
  return error.issues.map(({ path, message }) => `${path.map(String).join('.') || 'body'}: ${message}`).join('; ');
}

function ruleRows(db: Database.Database, seriesId: string) {
  return db.prepare('SELECT * FROM gs_series_rules WHERE series_id = ? ORDER BY seq').all(seriesId) as RuleRow[];
}

export function listPartSeriesRules(db: Database.Database, gameId: string): StoredSeriesRule[] {
  const series = seriesForGame(db, gameId);
  if (!series) return [];
  const order = new Map(series.parts.map((part, index) => [part.game, index]));
  const game = series.parts[order.get(gameId) ?? -1];
  if (!game || game.place === 'other') return [];
  const index = order.get(gameId)!;
  const departed = db.prepare('SELECT rule_id, reason, by, at FROM gs_rule_departures WHERE game_id = ? AND series_id = ?')
    .all(gameId, series.id) as (RuleDeparture & { rule_id: string })[];
  const departures = new Map(departed.map(({ rule_id, ...departure }) => [rule_id, departure]));
  return ruleRows(db, series.id).flatMap((row): StoredSeriesRule[] => {
    if ((order.get(row.since) ?? Infinity) > index) return [];
    const departure = departures.get(row.id);
    const meta = { id: seriesRuleReadId(row.id), series: series.id, seriesRule: row.id,
      by: row.by, createdAt: row.created_at, updatedAt: row.updated_at, ...(departure ? { departure } : {}) };
    const body = storedJson(row.body_json);
    const parsed = body.ok ? SeriesRuleSchema.safeParse(body.value) : undefined;
    if (parsed?.success && parsed.data.id === row.id && parsed.data.since === row.since) return [{ ...parsed.data, ...meta }];
    logDamaged(gameId, 'series rule', row.id, row.body_json);
    return [{ ...meta, title: row.id, unreadable: true }];
  });
}

export function departRule(gameId: string, input: unknown, opts: WriteOpts = {}): WriteResult<{ departure: RuleDeparture }> {
  return run(gameId, opts, (db, at) => {
    const parsed = DepartRuleSchema.safeParse(input);
    if (!parsed.success) refuse(issues(parsed.error));
    const { rule, reason, by } = parsed.data;
    const inherited = listPartSeriesRules(db, gameId).find((row) => row.id === rule || row.seriesRule === rule);
    if (!inherited) refuse(`No applicable series rule named "${rule}"`, 404);
    const who = byOf(by);
    if (inherited.departure?.reason === reason) return { changed: false, value: { departure: inherited.departure } };
    db.prepare(`INSERT INTO gs_rule_departures (game_id, series_id, rule_id, reason, by, at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(game_id, series_id, rule_id) DO UPDATE SET
      reason = excluded.reason, by = excluded.by, at = excluded.at`).run(gameId, inherited.series, inherited.seriesRule, reason, who, at);
    touchMeta(db, gameId, at);
    appendHistory(db, gameId, at, { who, kind: 'rule-departed', what: `Departed from series rule "${inherited.title}": ${reason}` });
    return { changed: true, value: { departure: { reason, by: who, at } } };
  }, true);
}
