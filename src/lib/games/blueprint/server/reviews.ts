import { verdictProvenance } from '@/lib/catalog/acceptance/judgeBridge';
import { craftForCell } from '@/lib/craft/craftCell';
import type { CraftVerdict } from '@/lib/craft/craft-verdicts-db';
import type { PipelineArtifact } from '@/lib/pipeline-artifacts-db';
import type { JudgeVerdict } from '@/lib/status/judge-verdicts-db';
import { judgedContentOfRow } from '@/lib/status/statusModel';
import { evidenceId } from '../production';

type Reference = Pick<PipelineArtifact, 'catalogId' | 'entityId' | 'step'>;
export const reference = (row: Reference) => ({ catalog: row.catalogId, entity: row.entityId, step: row.step });
const key = (row: Reference) => Object.values(reference(row)).map(encodeURIComponent).join('/');

export function reviewRows(artifacts: PipelineArtifact[], verdicts: JudgeVerdict[], grades: CraftVerdict[]) {
  const content = new Map(artifacts.map(row => [key(row), judgedContentOfRow(row)]));
  const facts = (v: JudgeVerdict | CraftVerdict) => ({
    ...reference(v), name: v.step, facts: { Model: v.model, Reviewed: v.judgedAt ?? 'Unknown', Entity: v.entityId },
  });
  return {
    judges: verdicts.map(v => ({
      ...facts(v), id: evidenceId.parse(key(v) + '/' + v.judge), level: v.verdict,
      state: verdictProvenance(v, content.get(key(v))), detail: v.findings,
      facts: { ...facts(v).facts, Judge: v.judge, Score: String(v.score), Rubric: String(v.rubricVersion ?? 'Unknown'),
        ...Object.fromEntries(Object.entries(v.dimensions ?? {}).map(([k, n]) => [k, String(n)])) },
    })),
    craft: grades.map(v => {
      const match = content.get(key(v));
      const projected = craftForCell(v.catalogId, v.step, [v], new Map(match ? [[v.entityId, match]] : []))?.craft;
      const state = !match ? 'unknown' : projected?.level === 'A0' ? 'superseded' : projected?.state ?? 'unknown';
      return { ...facts(v), id: evidenceId.parse(key(v)), state, level: v.aLevel,
        facts: { ...facts(v).facts, Lens: v.lens, Basis: projected?.because ?? 'No matching step audit' },
        detail: v.findings.map(f => f.criterion + ' · ' + f.detail).join('\n') || 'No findings recorded.' };
    }),
  };
}
