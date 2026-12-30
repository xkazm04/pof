import { z } from 'zod';
import { CollectionId, RecordId } from '@/lib/game-status/recordShape';
import { isWellFormedGameId } from '@/lib/games/types';

const Path = z.string().regex(/^(?:name|category|state|summary|tags|data(?:\.[^.\s[\]]+)+)$/, 'must name a record field or a dotted data field');
const Value = z.union([z.string(), z.number(), z.boolean()]);
const FilterSchema = z.strictObject({
  path: Path, is: z.array(Value).optional(), not: z.array(Value).optional(), has: z.boolean().optional(),
}).refine((f) => [f.is, f.not, f.has].filter((v) => v !== undefined).length === 1,
  'a filter needs exactly one of is, not or has');
export type Filter = z.infer<typeof FilterSchema>;
const Filters = z.array(FilterSchema).max(8).optional();
const bounds = { min: z.number().optional(), max: z.number().optional() };

export const RuleSchema = z.strictObject({
  id: RecordId,
  from: z.string().regex(/^[a-z][a-z0-9]{1,31}\.[a-z][a-zA-Z0-9]{1,47}$/).optional(),
  title: z.string().min(1).max(200),
  why: z.string().max(2000).optional(),
  weight: z.enum(['must', 'should']).default('must'),
  collection: CollectionId,
  where: Filters,
  must: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('has'), path: Path }),
    z.strictObject({ kind: z.literal('number'), path: Path, ...bounds }),
    z.strictObject({ kind: z.literal('one-of'), path: Path, values: z.array(Value).min(1).max(200) }),
    z.strictObject({ kind: z.literal('unique'), path: Path }),
    z.strictObject({ kind: z.literal('links-to'), to: CollectionId, ...bounds, where: Filters }),
    z.strictObject({ kind: z.literal('linked-from'), from: CollectionId, ...bounds, where: Filters }),
    z.strictObject({ kind: z.literal('total'), path: Path, ...bounds, by: Path.optional() }),
    z.strictObject({ kind: z.literal('count'), ...bounds, by: Path.optional() }),
    z.strictObject({ kind: z.literal('no-circle') }),
    z.strictObject({ kind: z.literal('never-says'), words: z.array(z.string().min(2).max(80)).min(1).max(200) }),
    z.strictObject({ kind: z.literal('beside'), path: Path, is: z.enum(['<', '<=', '=', '>=', '>']), to: CollectionId, other: Path }),
  ]),
}).superRefine(({ must }, ctx) => {
  if (must.kind !== 'number' && must.kind !== 'total' && must.kind !== 'count' && must.kind !== 'links-to' && must.kind !== 'linked-from') return;
  if (must.min === undefined && must.max === undefined && must.kind !== 'links-to' && must.kind !== 'linked-from') {
    ctx.addIssue({ code: 'custom', path: ['must', 'min'], message: 'min or max is required' });
  }
  if (must.min !== undefined && must.max !== undefined && must.min > must.max) {
    ctx.addIssue({ code: 'custom', path: ['must', 'min'], message: 'min must not exceed max' });
  }
});

export type Rule = z.infer<typeof RuleSchema>;
export const SeriesRuleSchema = RuleSchema.safeExtend({
  since: z.string().refine(isWellFormedGameId, 'must be a game id'),
  canon: z.array(RecordId).max(200).optional(),
});
export type SeriesRule = z.infer<typeof SeriesRuleSchema>;
export const SetSeriesRulesSchema = z.strictObject({
  rules: z.array(SeriesRuleSchema).min(1).max(200),
  by: z.string().optional(),
});
export type SetSeriesRulesBody = z.input<typeof SetSeriesRulesSchema>;
export interface SetSeriesRulesResult { added: number; updated: number; unchanged: number; total: number }
const SERIES_RULE_PREFIX = 'series~';
export const seriesRuleReadId = (id: string) => SERIES_RULE_PREFIX + id;
const InheritedRuleId = z.string().startsWith(SERIES_RULE_PREFIX)
  .refine((id) => RecordId.safeParse(id.slice(SERIES_RULE_PREFIX.length)).success, 'must name a series rule');
export const RuleReadId = z.union([RecordId, InheritedRuleId]);
export const DepartRuleSchema = z.strictObject({
  rule: RuleReadId,
  reason: z.string().trim().min(1).max(4000),
  by: z.string().optional(),
});
export type DepartRuleBody = z.input<typeof DepartRuleSchema>;
export interface RuleDeparture { reason: string; by: string; at: string }
export const RULE_STATES = ['holds', 'broken', 'unknown', 'departed'] as const;

export function ruleCollections(rule: Rule): string[] {
  const { must } = rule;
  if ('to' in must) return [rule.collection, must.to];
  if ('from' in must) return [rule.collection, must.from];
  return [rule.collection];
}

