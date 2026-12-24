/**
 * `pof.dimensions/1` - the design decisions a game's status is measured against: eight areas, each
 * holding the decisions ("dimensions") a game has to settle before it ships. A dimension id is
 * `<area>.<key>`. `DEFAULT_DIMENSIONS` is the base set (copied from the tested blueprint list,
 * `pof.blueprint-dimensions/0`); a genre pack adds decisions with `extendDimensions`, never by
 * editing the base, and a duplicate id is refused.
 *
 * `who` says who settles a decision: `ask` = the owner answers it, `propose` = the agent drafts an
 * answer the owner confirms, `derive` = the agent works it out from the game itself (the owner
 * still confirms). `applies` is `'all'` or the genre tags it applies to; `minComplexity` is the
 * smallest project size (1..3) that needs it. Both are guidance for onboarding: a decision that
 * does not apply to a game is marked `na` in its status, not dropped from the set.
 */
import { z } from 'zod';
import { addDuplicateIssues, runParse, type ParseResult } from './common.ts';
import { DEFAULT_DIMENSIONS, DIMENSIONS_FORMAT } from './dimensionSet.ts';
import { DECISION_STATE_LABELS } from './plain.ts';

export { DECISION_STATE_LABELS, DEFAULT_DIMENSIONS, DIMENSIONS_FORMAT };

const AreaId = z.string().regex(/^[a-z][a-z0-9]{1,31}$/, 'must be an area id: [a-z][a-z0-9]{1,31}');
/** `<area>.<key>`: a lowercase area id, a dot, then a camelCase key (`ship.storePage`). */
export const DimensionId = z
  .string()
  .regex(/^[a-z][a-z0-9]{1,31}\.[a-z][A-Za-z0-9]{1,47}$/, 'must be a dimension id: <area>.<camelCaseKey>');

export const DimensionWhoSchema = z.enum(['ask', 'propose', 'derive']);
export type DimensionWho = z.infer<typeof DimensionWhoSchema>;

export const DimensionAreaSchema = z.strictObject({
  id: AreaId,
  label: z.string().min(1),
  purpose: z.string().min(1),
});
export type DimensionArea = z.infer<typeof DimensionAreaSchema>;

export const DimensionSchema = z.strictObject({
  id: DimensionId,
  area: AreaId,
  label: z.string().min(1),
  question: z.string().min(1),
  who: DimensionWhoSchema,
  applies: z.union([z.literal('all'), z.array(z.string().min(1)).min(1)]),
  minComplexity: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  dependsOn: z.array(DimensionId),
});
export type Dimension = z.infer<typeof DimensionSchema>;

export const DimensionSetSchema = z
  .strictObject({
    format: z.literal(DIMENSIONS_FORMAT),
    areas: z.array(DimensionAreaSchema).min(1),
    dimensions: z.array(DimensionSchema).min(1),
  })
  .superRefine((set, ctx) => {
    addDuplicateIssues(ctx, set.areas.map((a) => a.id), ['areas'], 'id', 'area id');
    addDuplicateIssues(ctx, set.dimensions.map((d) => d.id), ['dimensions'], 'id', 'dimension id');
    const areas = new Set(set.areas.map((a) => a.id));
    const ids = new Set(set.dimensions.map((d) => d.id));
    set.dimensions.forEach((d, i) => {
      if (!areas.has(d.area)) {
        ctx.addIssue({ code: 'custom', path: ['dimensions', i, 'area'], message: `unknown area ${JSON.stringify(d.area)}` });
      } else if (!d.id.startsWith(`${d.area}.`)) {
        ctx.addIssue({ code: 'custom', path: ['dimensions', i, 'id'], message: `must start with its area "${d.area}."` });
      }
      d.dependsOn.forEach((dep, j) => {
        if (!ids.has(dep)) {
          ctx.addIssue({ code: 'custom', path: ['dimensions', i, 'dependsOn', j], message: `unknown dimension ${JSON.stringify(dep)}` });
        }
      });
    });
  });
export type DimensionSet = z.infer<typeof DimensionSetSchema>;

export function parseDimensions(input: unknown): ParseResult<DimensionSet> {
  return runParse(DimensionSetSchema, input);
}

/** What a genre pack adds: new areas (optional) and new decisions. Never a replacement. */
export interface DimensionExtension {
  areas?: DimensionArea[];
  dimensions: Dimension[];
}

/**
 * The base set plus a pack's additions, validated as one set. An id the base already has (area or
 * dimension) is refused with the issue at the extension's position, so a pack can never silently
 * redefine a base decision.
 */
export function extendDimensions(base: DimensionSet, extra: DimensionExtension): ParseResult<DimensionSet> {
  const baseAreas = new Set(base.areas.map((a) => a.id));
  const baseDims = new Set(base.dimensions.map((d) => d.id));
  const issues: { path: string; message: string }[] = [];
  (extra.areas ?? []).forEach((a, i) => {
    if (baseAreas.has(a.id)) issues.push({ path: `areas.${i}.id`, message: `area ${JSON.stringify(a.id)} is already in the base set` });
  });
  extra.dimensions.forEach((d, i) => {
    if (baseDims.has(d.id)) issues.push({ path: `dimensions.${i}.id`, message: `dimension ${JSON.stringify(d.id)} is already in the base set` });
  });
  if (issues.length > 0) return { ok: false, issues };
  return parseDimensions({
    format: DIMENSIONS_FORMAT,
    areas: [...base.areas, ...(extra.areas ?? [])],
    dimensions: [...base.dimensions, ...extra.dimensions],
  });
}

/**
 * Decision ids that moved when the set went from ten areas to eight (2026-12-17): Know-how and quality was folded
 * into the areas it measures, and Production merged into Ship. A stored row, a problem, an inbox item or a write
 * that names an old id means the new one. History lines keep the id they were written with (they are append-only);
 * readers map them through `currentDimensionId`.
 */
export const DIMENSION_RENAMES: Readonly<Record<string, string>> = {
  'knowhow.tests': 'tech.tests',
  'knowhow.playtest': 'play.playtest',
  'knowhow.certification': 'ship.certification',
  'production.agents': 'ship.agents',
  'production.milestones': 'ship.milestones',
  'production.budget': 'ship.budget',
  'production.team': 'ship.team',
  'production.cadence': 'ship.cadence',
  'production.risks': 'ship.risks',
};

/**
 * Decisions that left the status in the same change: which framework pack and which know-how rules a game follows
 * are the agent's working settings, not design decisions the owner settles. A stored row for one is kept and
 * ignored; a problem, evidence line or inbox item on one is re-homed to the decision named here.
 */
export const RETIRED_DIMENSIONS: Readonly<Record<string, string>> = {
  'knowhow.framework': 'tech.engine',
  'knowhow.rules': 'tech.tests',
};

/** The current id for `id`: itself, its rename, or `undefined` when it is retired or unknown to the base set. */
export function currentDimensionId(id: string): string | undefined {
  if (id in DIMENSION_RENAMES) return DIMENSION_RENAMES[id];
  if (id in RETIRED_DIMENSIONS) return undefined;
  return DEFAULT_DIMENSIONS.dimensions.some((d) => d.id === id) ? id : undefined;
}

/**
 * The display order of a set: by area (the set's area order), then the smallest project size first,
 * then the set's own order. "The first open decision" (the snapshot's `dominant`) is first in this order.
 */
export function orderedDimensions(set: DimensionSet): Dimension[] {
  const areaIndex = new Map(set.areas.map((a, i) => [a.id, i]));
  return set.dimensions
    .map((d, i) => ({ d, i }))
    .sort((x, y) => (areaIndex.get(x.d.area) ?? 0) - (areaIndex.get(y.d.area) ?? 0)
      || x.d.minComplexity - y.d.minComplexity
      || x.i - y.i)
    .map((x) => x.d);
}
