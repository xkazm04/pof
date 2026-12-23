/**
 * Server-only: a record's production steps, graded as its room's table grades them (`read/l1/catalog.ts`): a pass
 * whose newest review failed, or whose own text says it is blocked (`stepBlocked.ts`), is partial, so a page never says "done" for a step its own row calls partial. Each step
 * carries its reason in plain words (`read/stepReason.ts`), the review, and the check's own words as `raw` for Sources.
 */
import type { RuleStep } from '@/lib/floor/model/l2/rules';
import { catalogSteps, listReviews, listStepResults } from '@/lib/records/store';
import type { StepResult, StepReview } from '@/lib/records/types';
import { trunc } from '../derive';
import { reviewSentence } from '../reviewWords';
import { stepReason } from '../stepReason';
import { storeRead } from '../storeRead';
import { readVerdict } from './rules/words';
import { blockedSteps } from './stepBlocked';

/** One step: `a` undefined = nobody has started it; `own` false = made outside the pipeline's own steps; `blocked` = what its own result says is not finished. */
export function gradedStep(name: string, a: StepResult | undefined, judged: StepReview | undefined, own: boolean, catalogId?: string, blocked?: string): RuleStep {
  const verdict = a && judged ? readVerdict(judged, a.contentHash) : undefined;
  const stop = a?.status === 'pass' ? blocked : undefined;
  const raw = trunc(a?.reason, 4000);
  return {
    name, reason: stop ?? stepReason(name, a?.status, a?.reason, catalogId),
    state: !a ? 'missing' : a.status === 'pass' && verdict?.passed !== false && !stop ? 'done' : 'partial',
    ...(verdict ? { verdict } : {}), ...(own ? {} : { extra: true }), ...(raw ? { raw } : {}),
  };
}

/** The newest verdict of each step, from a list of verdicts of one record. */
export function newestByStep(verdicts: readonly StepReview[]): Map<string, StepReview> {
  const out = new Map<string, StepReview>();
  for (const v of [...verdicts].sort((a, b) => (a.judgedAt ?? '').localeCompare(b.judgedAt ?? ''))) out.set(v.step, v);
  return out;
}

/** Why a step that was made is not done: the review that sent it back, else its own reason. */
export const openBecause = (x: RuleStep): string =>
  x.verdict?.passed === false ? reviewSentence(x.verdict) : x.reason;

export interface RecordSteps {
  /** Every pipeline step in order, then any step made outside the pipeline. */
  all: RuleStep[];
  /** One step by name; a step the record has not got yet is missing. */
  at: (name: string) => RuleStep;
  /** Whether this catalog's pipeline has the step at all: without it nothing measures the thing. */
  measures: (name: string) => boolean;
}

/** A catalog's step names in production order; none when they can not be read (logged). */
export const stepsOfCatalog = (catalogId: string): string[] => storeRead(`the steps of ${catalogId}`, [], () => catalogSteps(catalogId));

/** The step results and the reviews of a catalog, or of one record; none when they can not be read (logged). */
export const resultsOf = (catalogId: string, entityId?: string): StepResult[] => storeRead(`the step results of ${catalogId}`, [], () => listStepResults(catalogId, entityId));
export const reviewsOf = (catalogId: string, entityId?: string): StepReview[] => storeRead(`the reviews of ${catalogId}`, [], () => listReviews(catalogId, entityId));

/** The steps of every record of one catalog; the artifacts and verdicts are read once. */
export function stepReader(catalogId: string): (entityId: string) => RecordSteps {
  const group = <T extends { entityId: string }>(all: readonly T[]): Map<string, T[]> => {
    const out = new Map<string, T[]>();
    for (const x of all) out.set(x.entityId, [...(out.get(x.entityId) ?? []), x]);
    return out;
  };
  const labels = stepsOfCatalog(catalogId);
  const artifacts = group(resultsOf(catalogId));
  const verdicts = group(reviewsOf(catalogId));
  const blocked = blockedSteps(catalogId);
  return (entityId) => {
    const mine = new Map((artifacts.get(entityId) ?? []).map((a) => [a.step, a]));
    const judged = newestByStep(verdicts.get(entityId) ?? []);
    const step = (name: string) => gradedStep(name, mine.get(name), judged.get(name), labels.includes(name), catalogId, blocked(entityId, name));
    const all = [...labels, ...[...mine.keys()].filter((s) => !labels.includes(s))].map(step);
    return { all, at: (name) => all.find((x) => x.name === name) ?? step(name), measures: (name) => labels.includes(name) || mine.has(name) };
  };
}
