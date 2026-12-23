import { sourcedGuard } from './acceptance/sourced';
import { templateGuard } from './acceptance/template';
import type { LabEntity } from '@/components/layout-lab/useLabCatalogData';
import type { StepOutput } from '@/components/layout-lab/labPipelineStore';
import { groundPackagingClaim, isPackagingStep } from './packaging/packagingClaim';
import type { CatalogPipeline, StepSpec } from './stepSpec';

const _registry = new Map<string, CatalogPipeline>();

/**
 * A packaging step whose claim (`ueAssets`) names each asset where the step that makes it writes it (see
 * `packaging/packagingClaim.ts`). The siblings are read with the entity's `data` blanked, so the claim follows the
 * entity's id and name only: a claim that read the data would make a template stub look like the entity's own content
 * (`produceTemplate.ts`). Same arity as the authored body, which is what `readsDirection` measures.
 */
function withGroundedClaim(step: StepSpec, steps: readonly StepSpec[]): StepSpec {
  const grounded = (entity: LabEntity, direction?: string): StepOutput => {
    const out = step.produce(entity, direction);
    if (!out.ueAssets?.length) return out;
    const declared = steps.filter((s) => s !== step).flatMap((s) => {
      try {
        return s.produce({ ...entity, data: {} }).ueAssets ?? [];
      } catch {
        return []; // a body that needs the data declares nothing here; the claim keeps its own path for that name
      }
    });
    return { ...out, ueAssets: groundPackagingClaim(out.ueAssets, declared) };
  };
  const produce: StepSpec['produce'] = step.produce.length >= 2
    ? (entity, direction) => grounded(entity, direction)
    : (entity) => grounded(entity);
  return { ...step, produce };
}

/**
 * Called at module load by each src/lib/catalog/pipelines/<id>.ts file.
 *
 * Every step's checker is wrapped ONCE here with the SOURCED guard (`acceptance/sourced.ts`): a step
 * artifact seeded from a reference source can never grade `pass` — and with the TEMPLATE guard
 * (`acceptance/template.ts`): a data-blind stub written for a non-exemplar entity can't either.
 * Registration is the one place every grading path reads `accept` from, so neither guard can be
 * bypassed by any of them. `produce` is NOT wrapped for the guards: the stamp is added at the stub write sites. Only a
 * packaging step's `produce` is, so its claim agrees with its siblings' paths ({@link withGroundedClaim}).
 */
export function registerCatalogPipeline(pipeline: CatalogPipeline): void {
  _registry.set(pipeline.catalogId, {
    ...pipeline,
    steps: pipeline.steps
      .map((s) => (isPackagingStep(s) ? withGroundedClaim(s, pipeline.steps) : s))
      .map((s) => ({ ...s, accept: templateGuard(sourcedGuard(s.accept)) })),
  });
}

export function getCatalogPipeline(catalogId: string): CatalogPipeline | null {
  return _registry.get(catalogId) ?? null;
}

export function allCatalogPipelines(): CatalogPipeline[] {
  return [..._registry.values()];
}

/** Test-only reset. */
export function _resetRegistry(): void {
  _registry.clear();
}
