import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { listVerdicts, upsertVerdict } from '@/lib/status/judge-verdicts-db';
import { listAllArtifacts, listArtifactVerdicts } from '@/lib/pipeline-artifacts-db';
import { currentStepBinding } from '@/lib/judge/stepBinding';
import { admitJudgeVerdict } from '@/lib/judge/admission';
import { verdictProvenance } from '@/lib/catalog/acceptance/judgeBridge';
import type { StandingVerdict } from '@/lib/judge/verdictStanding';
import { rejudgePlan, planPriorKey, type PlanStep } from '@/lib/judge/rejudgePlan';
import type { PriorVerdict } from '@/lib/judge/fleetPlan';
import { RUBRIC_VERSION } from '@/lib/judge/rubrics';
import { deliverableClassOf } from '@/lib/judge/dimensions';
import { judgeTaskType, type JudgeTaskType } from '@/lib/judge/spendMeter';
import { getStepFact, isSyntheticEntity, judgedContentOfRow } from '@/lib/status/statusModel';
import { getBudgetStatus, getTaskTypeEstimate } from '@/lib/cli-spend-db';

/** Key an artifact/verdict pair identically so the two tables can be joined. */
function key(catalogId: string, entityId: string, step: string): string {
  return `${catalogId}\u0000${entityId}\u0000${step}`;
}

/**
 * The rejudge preview (`?plan=1[&force=1]`): what `judge-run` would re-judge, why, and what it
 * would cost against the remaining budget. READ-ONLY - it spawns nothing and writes no verdict.
 * Uses the harness's own skip rule, so the preview cannot disagree with the run.
 */
function rejudgePreview(catalogId: string | undefined, force: boolean) {
  const steps: PlanStep[] = [];
  for (const a of listAllArtifacts(catalogId ? { catalogId } : undefined)) {
    if (isSyntheticEntity(a.entityId)) continue;
    const cls = deliverableClassOf(getStepFact(a.catalogId, a.step)?.deliverable ?? '', a.catalogId, a.step);
    if (cls) steps.push({ catalogId: a.catalogId, entityId: a.entityId, step: a.step, cls, data: a.data });
  }
  const b = getBudgetStatus();
  const estimates: Partial<Record<JudgeTaskType, number | null>> = {};
  for (const t of new Set(steps.map((s) => judgeTaskType(s.cls)))) estimates[t] = getTaskTypeEstimate(t)?.avgCostUsd ?? null;
  const priors = new Map<string, PriorVerdict>();
  for (const v of listVerdicts(catalogId)) priors.set(planPriorKey(v.catalogId, v.entityId, v.step, v.judge), v);
  return rejudgePlan({
    steps, priors, rubricVersion: RUBRIC_VERSION, estimates, force,
    budget: {
      dailyExceeded: b.dailyExceeded, monthlyExceeded: b.monthlyExceeded,
      dailyRemainingUsd: b.dailyRemainingUsd, monthlyRemainingUsd: b.monthlyRemainingUsd,
    },
  });
}

/**
 * GET /api/judge-verdicts[?catalogId=] — the content-quality judgments layer.
 *
 * Each row carries an ADDITIVE `provenance`: the standing `judgeBridge.verdictProvenance` gives
 * it against the artifact on record. Only the server holds those artifacts, so a client cannot
 * derive it — and a reporting surface that guessed would state a quality number the acceptance
 * layer does not believe (the Verdicts tab counted every stored row, superseded and stale
 * included). Additive: existing consumers type the response as `JudgeVerdict[]` and ignore it.
 */
export async function GET(req: NextRequest) {
  try {
    const catalogId = req.nextUrl.searchParams.get('catalogId') ?? undefined;
    if (req.nextUrl.searchParams.get('plan') === '1') {
      return apiSuccess(rejudgePreview(catalogId, req.nextUrl.searchParams.get('force') === '1'));
    }
    const verdicts = listVerdicts(catalogId);
    // Blob-free, and only for catalogs that HAVE a verdict: the binding is the stored content hash.
    const artifacts = new Map(
      [...new Set(verdicts.map((v) => v.catalogId))]
        .flatMap((id) => listArtifactVerdicts(id))
        .map((a) => [key(a.catalogId, a.entityId, a.step), a]),
    );
    const standing: StandingVerdict[] = verdicts.map((v) => {
      const art = artifacts.get(key(v.catalogId, v.entityId, v.step));
      return { ...v, provenance: verdictProvenance(v, art ? judgedContentOfRow(art) : undefined) };
    });
    return apiSuccess(standing);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'judge-verdicts GET failed', 500);
  }
}

const verdictSchema = z.object({
  catalogId: z.string().min(1),
  entityId: z.string().min(1),
  step: z.string().min(1),
  judge: z.enum(['llm-panel', 'vlm', 'human']),
  verdict: z.enum(['pass', 'fail']),
  score: z.number().min(0).max(100),
  findings: z.string().min(10, 'a verdict without findings is not auditable'),
  model: z.string().min(1),
  effort: z.string().optional(),
  rubricVersion: z.number().int().optional(),
  /** Per-dimension 0-100 craft scores (WS2). Additive — old clients omit it. */
  dimensions: z.record(z.string(), z.number().min(0).max(100)).optional(),
  /** Fingerprint of the content judged. Optional: when the producer doesn't supply one the
   *  route derives it from the artifact on record (below), so every writer binds. An empty
   *  string is refused: it passed as "supplied" and stored the verdict with no binding. */
  contentHash: z.string().min(1).optional(),
});

/**
 * POST /api/judge-verdicts — upsert one judgment. Unlike pipeline-artifacts there is no
 * server-side re-grade: the judge IS the grader; `model` + `findings` make it auditable.
 *
 * The route DOES stamp the verdict's content binding: `contentHash` is derived here from the
 * artifact on record for the same (catalog, entity, step) unless the producer supplied one.
 * Binding at the single write seam means every producer — `scripts/judge-run.ts`, the gap-loop
 * scripts, anything future — is bound without opting in, and a verdict can never again outlive
 * the content it judged. A step with no artifact yet leaves the hash NULL (unknown provenance,
 * never a fabricated binding). The lookup is the shared step-binding door
 * (`@/lib/judge/stepBinding`) that craft gauges stamp through too.
 *
 * Before anything is stored the verdict passes the admission door (`@/lib/judge/admission`):
 * a pass under a rubric this build does not hold, or a current-rubric non-human pass below
 * `BANDS.shippable`, is a 400 naming why. A fail is admitted at any score.
 */
export async function POST(req: NextRequest) {
  const denied = requireOperator(req);
  if (denied) return denied;
  try {
    const parsed = verdictSchema.safeParse(await req.json().catch(() => undefined));
    if (!parsed.success) return apiError('Invalid judge verdict', 400, parsed.error.issues);
    const admitted = admitJudgeVerdict(parsed.data);
    if (!admitted.ok) return apiError(admitted.error.join('; '), 400, admitted.error);
    const v = admitted.data;
    const contentHash = v.contentHash ?? currentStepBinding(v.catalogId, v.entityId, v.step)?.contentHash;
    return apiSuccess(upsertVerdict({ ...v, ...(contentHash ? { contentHash } : {}) }));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'judge-verdicts POST failed', 500);
  }
}
