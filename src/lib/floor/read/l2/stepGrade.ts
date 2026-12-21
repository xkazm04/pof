/**
 * Server-only: a record's production steps, graded as its room's table grades them (`read/l1/catalog.ts`): a pass
 * whose newest review failed is partial, so a page never says "done" for a step its own row calls partial. Each step
 * carries its reason in plain words (`read/stepReason.ts`), the review, and the check's own words as `raw` for Sources.
 */
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import type { RuleStep } from '@/lib/floor/model/l2/rules';
import { listArtifactVerdicts } from '@/lib/pipeline-artifacts-db';
import { listVerdicts, type JudgeVerdict } from '@/lib/status/judge-verdicts-db';
import { trunc } from '../derive';
import { stepReason } from '../stepReason';
import { readVerdict } from './rules/words';

export type StepArtifact = ReturnType<typeof listArtifactVerdicts>[number];

/** One step: `a` undefined = nobody has started it; `own` false = made outside the pipeline's own steps. */
export function gradedStep(name: string, a: StepArtifact | undefined, judged: JudgeVerdict | undefined, own: boolean, catalogId?: string): RuleStep {
  const verdict = a && judged ? readVerdict(judged, a.contentHash) : undefined;
  const raw = trunc(a?.reason, 4000);
  return {
    name, reason: stepReason(name, a?.status, a?.reason, catalogId),
    state: !a ? 'missing' : a.status === 'pass' && verdict?.passed !== false ? 'done' : 'partial',
    ...(verdict ? { verdict } : {}), ...(own ? {} : { extra: true }), ...(raw ? { raw } : {}),
  };
}

/** The newest verdict of each step, from a list of verdicts of one record. */
export function newestByStep(verdicts: readonly JudgeVerdict[]): Map<string, JudgeVerdict> {
  const out = new Map<string, JudgeVerdict>();
  for (const v of [...verdicts].sort((a, b) => (a.judgedAt ?? '').localeCompare(b.judgedAt ?? ''))) out.set(v.step, v);
  return out;
}

/** Why a step that was made is not done: the review that sent it back, else its own reason. */
export const openBecause = (x: RuleStep): string =>
  x.verdict?.passed === false ? (x.verdict.score === undefined ? 'Its last review sent it back.' : `Its last review scored ${x.verdict.score}, below the bar.`) : x.reason;

export interface RecordSteps {
  /** Every pipeline step in order, then any step made outside the pipeline. */
  all: RuleStep[];
  /** One step by name; a step the record has not got yet is missing. */
  at: (name: string) => RuleStep;
  /** Whether this catalog's pipeline has the step at all: without it nothing measures the thing. */
  measures: (name: string) => boolean;
}

/** The steps of every record of one catalog; the artifacts and verdicts are read once. */
export function stepReader(catalogId: string): (entityId: string) => RecordSteps {
  const group = <T extends { entityId: string }>(read: () => readonly T[]): Map<string, T[]> => {
    const out = new Map<string, T[]>();
    try { for (const x of read()) out.set(x.entityId, [...(out.get(x.entityId) ?? []), x]); } catch { /* no store: nothing has been made or judged */ }
    return out;
  };
  const labels = getCatalogPipeline(catalogId)?.steps.map((s) => s.label) ?? [];
  const artifacts = group(() => listArtifactVerdicts(catalogId));
  const verdicts = group(() => listVerdicts(catalogId));
  return (entityId) => {
    const mine = new Map((artifacts.get(entityId) ?? []).map((a) => [a.step, a]));
    const judged = newestByStep(verdicts.get(entityId) ?? []);
    const step = (name: string) => gradedStep(name, mine.get(name), judged.get(name), labels.includes(name), catalogId);
    const all = [...labels, ...[...mine.keys()].filter((s) => !labels.includes(s))].map(step);
    return { all, at: (name) => all.find((x) => x.name === name) ?? step(name), measures: (name) => labels.includes(name) || mine.has(name) };
  };
}
