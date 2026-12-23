import { NextRequest } from 'next/server';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { buildRefinePrompt } from '@/lib/one-shot/design-prompts';
import { proposalEnvelope } from '@/lib/one-shot/proposal-issues';
import { seededLinkContext } from '@/lib/one-shot/proposal-link-context';
import { startExecution, awaitCallback } from '@/lib/claude-terminal/cli-service';
import { listRules } from '@/lib/project-rules-db';
import { resolveDispatchModelChoice } from '@/lib/model-policy';
import { UI_TIMEOUTS } from '@/lib/constants';
import { oneShotProjectDir } from '@/lib/one-shot/projectDir';
import type { CatalogDistribution } from '@/lib/catalog/gap-analysis';
import { asGapTarget } from '@/lib/catalog/gap-analysis/rankGaps';
import type { OneShotProposal } from '@/stores/oneShotJobStore';

/**
 * POST /api/one-shot/refine
 * Body: { catalogId: string; distribution: CatalogDistribution; prior: OneShotProposal; userInput: string;
 *         userHint?: string; target?: GapTarget }
 * Mirrors /propose (same target rules) but uses buildRefinePrompt + a prior proposal.
 */
export async function POST(req: NextRequest) {
  // The session runs with permissions skipped: only this app (or a token holder) may start one.
  const denied = requireOperator(req);
  if (denied) return denied;
  try {
    const body = await req.json() as Record<string, unknown>;
    const catalogId = typeof body.catalogId === 'string' ? body.catalogId : '';
    const distribution = body.distribution as CatalogDistribution | undefined;
    const prior = body.prior as OneShotProposal | undefined;
    const userInput = typeof body.userInput === 'string' ? body.userInput : '';

    if (!catalogId) return apiError('catalogId is required', 400);
    if (!distribution || typeof distribution !== 'object') return apiError('distribution is required', 400);
    if (!prior || typeof prior !== 'object') return apiError('prior is required', 400);
    if (!userInput) return apiError('userInput is required', 400);

    const userHint = typeof body.userHint === 'string' ? body.userHint : undefined;
    const target = body.target == null ? undefined : asGapTarget(body.target);
    if (target === null) return apiError('target is malformed', 400);
    if (target && target.catalogId !== catalogId) {
      return apiError(`target is for '${target.catalogId}', not '${catalogId}'`, 400);
    }

    const prompt = buildRefinePrompt(catalogId, distribution, listRules(), prior, userInput, { target, userHint });

    // Quality Program: govern this dispatch the same way one-shot-step's CLI produce
    // is governed — it was previously unpinned, spawning on whatever model the CLI
    // session defaulted to.
    const { model, effort } = resolveDispatchModelChoice({ taskType: 'one-shot-refine' });
    const executionId = startExecution(oneShotProjectDir(), prompt, undefined, undefined, {
      enableMcp: true,
      ...(model ? { model } : {}),
      ...(effort ? { effort } : {}),
      attribution: { moduleId: catalogId, taskType: 'one-shot-refine', taskLabel: `Refine ${catalogId}` },
    });
    const parsed = await awaitCallback(executionId, { timeoutMs: UI_TIMEOUTS.callbackAwaitTimeout, signal: req.signal }) as Record<string, unknown>;

    return apiSuccess(proposalEnvelope(parsed, { catalogId, ...seededLinkContext() }));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'refine failed', 500);
  }
}
