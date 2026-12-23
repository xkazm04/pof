import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import {
  listCraftVerdicts,
  listCraftVerdictHistory,
  craftHistoryIndex,
  craftVerdictKey,
  upsertCraftVerdict,
  PROCESS_ENTITY,
  PROCESS_STEP,
} from '@/lib/craft/craft-verdicts-db';
import { buildCraftTrend, craftMovementOf, craftTrendSummary } from '@/lib/craft/craftCell';
import { LENS_IDS } from '@/lib/craft/lens-map';
import { currentStepBinding } from '@/lib/judge/stepBinding';
import { admitCraftGauge } from '@/lib/craft/admission';
import { listCoverageGaps, replaceCoverageGaps } from '@/lib/craft/craft-coverage-gaps-db';
import { summarizeCoverageGaps } from '@/lib/craft/coverage-gaps';

/**
 * GET /api/craft-verdicts[?catalogId=] — the A-axis storage layer (craft gauges).
 *
 * Display + routing only: nothing in acceptance or statusModel's grade derivation reads
 * this route or its table, so a craft verdict can never move an R-grade. Staleness is
 * NOT computed here — the client already holds the current artifacts and projects each
 * verdict through `craftOf` (src/lib/status/craft.ts) against the content on record: by
 * `contentHash` when both sides carry a comparable one, by timestamp otherwise.
 *
 * Each returned verdict carries its `movement` (A-level change across the kept gauge log)
 * when it has been gauged more than once, joined from ONE extra query for the whole
 * response — the /status map holds ~342 cells and must not pay a request per chip.
 *
 * `?entityId=&step=&history=1` returns that one cell's full trend instead (points +
 * summary), for a detail view that wants every kept point rather than the delta.
 *
 * `?coverageGaps=1[&catalogId=]` returns the coverage channel instead: every visible-but-uncovered
 * defect the auditors reported, plus a per-lens roll-up for the lens author (see
 * src/lib/craft/coverage-gaps.ts). Addressed to the rubric author; no gauge reads it.
 */
export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams;
    const catalogId = q.get('catalogId') ?? undefined;

    if (q.get('coverageGaps') === '1') {
      const gaps = listCoverageGaps(catalogId);
      return apiSuccess({ gaps, byLens: summarizeCoverageGaps(gaps) });
    }

    if (q.get('history') === '1') {
      const entityId = q.get('entityId');
      const step = q.get('step');
      if (!catalogId || !entityId || !step) {
        return apiError('history requires catalogId, entityId and step', 400);
      }
      const points = listCraftVerdictHistory(catalogId, entityId, step);
      const trend = buildCraftTrend(points);
      return apiSuccess({
        catalogId,
        entityId,
        step,
        history: points,
        trend,
        movement: craftMovementOf(trend) ?? null,
        summary: craftTrendSummary(trend),
      });
    }

    const verdicts = listCraftVerdicts(catalogId);
    const historyByCell = craftHistoryIndex(catalogId);
    return apiSuccess(
      verdicts.map((v) => {
        const kept = historyByCell.get(craftVerdictKey(v.catalogId, v.entityId, v.step)) ?? [];
        const movement = craftMovementOf(buildCraftTrend(kept));
        return movement ? { ...v, movement } : v;
      }),
    );
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'craft-verdicts GET failed', 500);
  }
}

const findingSchema = z.object({
  criterion: z.string().min(1, 'a finding must name the violated lens criterion'),
  detail: z.string().min(10, 'a finding without detail is not auditable'),
  class: z.enum(['content', 'capability', 'ux']),
  // 1-based position in the lens file's DISQUALIFIERS list when this finding reports a fired
  // disqualifier; the admission door then enforces that list's cap on aLevel.
  disqualifier: z.number().int().min(1).optional(),
});

/**
 * What the gauge COST, if the writer happens to know.
 *
 * Every field is optional and so is the whole block: the only thing writing craft verdicts
 * today is an agent following the craft-loop skill, which cannot report its own spend. It must
 * keep working — so an absent cost degrades to a cost-unknown ledger row, never a rejection.
 * `costKnown: false` may also be sent explicitly to disclaim a reported number.
 */
const craftCostSchema = z.object({
  costUsd: z.number().nonnegative().optional(),
  costKnown: z.boolean().optional(),
  tokensIn: z.number().int().nonnegative().optional(),
  tokensOut: z.number().int().nonnegative().optional(),
  cacheReadTokens: z.number().int().nonnegative().optional(),
  cacheCreationTokens: z.number().int().nonnegative().optional(),
  durationMs: z.number().nonnegative().optional(),
  sessionKey: z.string().nullable().optional(),
  isError: z.boolean().optional(),
});

// A defect the auditor can see that NO lens criterion covers. Proposal for the next lens version,
// stored beside the gauge and never read by it — it cannot change aLevel (coverage-gaps.ts).
const coverageGapSchema = z.object({
  detail: z.string().min(10, 'a coverage remark without detail is not auditable'),
});

const craftVerdictSchema = z.object({
  catalogId: z.string().min(1),
  entityId: z.string().min(1),
  step: z.string().min(1),
  // Server-derived (src/lib/craft/admission.ts): optional assertions — a mismatch is a 400.
  lens: z.enum(LENS_IDS).optional(),
  lensVersion: z.number().int().min(1).optional(),
  aLevel: z.enum(['A1', 'A2', 'A3', 'A4']),
  // A1–A3 must explain the gap; a clean A4 may have none.
  findings: z.array(findingSchema),
  coverageGaps: z.array(coverageGapSchema).max(10).optional(),
  model: z.string().min(1),
  effort: z.string().optional(),
  /** The hash of the content the auditor READ (`contentHash` on the summary read). Absent: the row on record. */
  contentHash: z.string().min(1).optional(),
  cost: craftCostSchema.optional(),
});

/**
 * POST /api/craft-verdicts — upsert one craft gauge. Like judge-verdicts there is no
 * server-side re-grade (the auditor IS the gauge; `model` + `findings` make it
 * auditable) — but the route stamps the CONTENT BINDING through the shared step-binding
 * door (`@/lib/judge/stepBinding`, the same one judge verdicts use): `contentHash` =
 * `stepContentHash` of the artifact on record for the same (catalog, entity, step), plus its
 * `artifactUpdatedAt` (the anchor a hash-less reader still needs). Every producer binds
 * without opting in, and a drain re-upserting identical data no longer reads the gauge stale.
 * An auditor that sends the `contentHash` it read is bound to THAT content, as a judge verdict is.
 * A row with no artifact (the `__process__` scorecard) carries neither — staleness unknown,
 * never fabricated.
 *
 * The write is METERED into `cli_spend` under the `craft` module (`craftSpendRecord`), so the
 * A-axis campaign's spend is visible beside the R-axis judge fleet's instead of nowhere. An
 * optional `cost` block carries what the writer knows; omitting it records the gauge as
 * cost-unknown, never as free.
 *
 * Before anything is stored the gauge passes the admission door (`@/lib/craft/admission`):
 * the lens and lensVersion are DERIVED from the audited step fact + `LENS_VERSIONS` (a writer
 * may omit them; one that names a different lens or version is a 400 naming the expected one),
 * and a level above the medium's roof (craft-ceilings.json) is a 400 — not awardable.
 */
export async function POST(req: NextRequest) {
  const denied = requireOperator(req);
  if (denied) return denied;
  try {
    const parsed = craftVerdictSchema.safeParse(await req.json().catch(() => undefined));
    if (!parsed.success) return apiError('Invalid craft verdict', 400, parsed.error.issues);
    const { cost, coverageGaps, ...v } = parsed.data;
    if (v.aLevel !== 'A4' && v.findings.length === 0) {
      return apiError('a below-A4 gauge must name at least one finding', 400);
    }
    const isProcess = v.step === PROCESS_STEP || v.entityId === PROCESS_ENTITY;
    const admitted = admitCraftGauge(v, { isProcess });
    if (!admitted.ok) return apiError(admitted.error.join('; '), 400, admitted.error);
    const onRecord = isProcess ? null : currentStepBinding(v.catalogId, v.entityId, v.step);
    // A gauge of content the step no longer holds keeps ITS hash and takes no time anchor from the
    // row that replaced it, so it reads stale instead of current.
    const binding = !isProcess && v.contentHash && v.contentHash !== onRecord?.contentHash ? { contentHash: v.contentHash, updatedAt: undefined } : onRecord;
    const stored = (
      upsertCraftVerdict(
        {
          ...v,
          ...admitted.data,
          ...(binding ? { contentHash: binding.contentHash } : {}),
          ...(binding?.updatedAt ? { artifactUpdatedAt: binding.updatedAt } : {}),
        },
        cost,
      )
    );
    // The channel is stored AFTER the gauge and never feeds it: the level above is already final.
    // Current picture per cell — a re-gauge that reports none clears the cell's earlier remarks.
    const kept = replaceCoverageGaps({ ...v, ...admitted.data }, coverageGaps ?? []);
    return apiSuccess(kept.length ? { ...stored, coverageGaps: kept } : stored);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'craft-verdicts POST failed', 500);
  }
}
