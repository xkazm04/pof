/**
 * A produce prompt carries the quality pack of the class its step is JUDGED as. The judge routes a
 * step by catalog AND step (`deliverableClassOf(deliverable, catalogId, step)`); the prompt builder
 * left the step out, so a wireframe and a glyph set were produced against "exactly one glyph".
 */
import { describe, it, expect, vi } from 'vitest';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-step-prompt-class-${process.pid}.db`;
});

import '@/lib/catalog/pipelines/registry.generated';
import { allCatalogPipelines } from '@/lib/catalog/pipeline-registry';
import { buildStepProducePrompt } from '@/lib/catalog/stepPrompt';
import { deliverableClassOf } from '@/lib/judge/dimensions';
import { qualityPack } from '@/lib/prompts/quality';
import { getStepFact } from '@/lib/status/statusModel';

const entity = { id: 'e1', name: 'Probe', lifecycle: 'planned', data: {} } as Parameters<typeof buildStepProducePrompt>[1];

describe('buildStepProducePrompt: the pack matches the judged class', () => {
  it('for every registered step', () => {
    const wrong: string[] = [];
    for (const { catalogId, steps } of allCatalogPipelines()) {
      for (const spec of steps) {
        const cls = deliverableClassOf(getStepFact(catalogId, spec.label)?.deliverable ?? '', catalogId, spec.label);
        if (!cls) continue;
        if (!buildStepProducePrompt(spec, entity, undefined, { catalogId }).startsWith(qualityPack(cls, catalogId))) wrong.push(`${catalogId}::${spec.label} (${cls})`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
