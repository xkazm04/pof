/**
 * Server-only: a pipeline step's state on a record page, graded as the room's table grades it (`read/l1/catalog.ts`):
 * a pass whose newest review failed is partial, so a record never says "done" for a step its own row calls partial.
 */
import { listVerdicts, type JudgeVerdict } from '@/lib/status/judge-verdicts-db';
import type { PipelineArtifact } from '@/lib/pipeline-artifacts-db';
import { stepState } from './catalog';

export interface StepGrade { state: 'done' | 'partial' | 'missing'; /** The failed review in words, when one decides. */ review?: string }
export type StepGrader = (entityId: string, step: string, a: PipelineArtifact | null) => StepGrade;

/** The grader of one catalog; its verdicts are read once. */
export function stepGrader(catalogId: string): StepGrader {
  const newest = new Map<string, JudgeVerdict>();
  let verdicts: readonly JudgeVerdict[] = [];
  try { verdicts = listVerdicts(catalogId); } catch { /* no verdict store: the step's own status decides */ }
  for (const v of verdicts) {
    const at = `${v.entityId}\u0000${v.step}`;
    const seen = newest.get(at);
    if (!seen || (v.judgedAt ?? '') >= (seen.judgedAt ?? '')) newest.set(at, v);
  }
  return (entityId, step, a) => {
    const state = stepState(a);
    const v = a ? newest.get(`${entityId}\u0000${step}`) : undefined;
    return v?.verdict === 'fail' && state === 'done' ? { state: 'partial', review: `Its last review scored ${v.score}, below the bar.` } : { state };
  };
}
