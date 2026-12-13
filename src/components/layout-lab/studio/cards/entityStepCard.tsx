'use client';

/**
 * A pipeline step, read-only: the step's own View (`ViewPanel`, the generic renderer every non-Items step uses)
 * over the artifact the server stores for it. No Produce and no Acceptance here — grading lives in Production,
 * and the card's button opens the step there (a click and a history entry, never automatic).
 */
import '@/lib/catalog/pipelines/registry.generated';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { Button } from '@/components/layout-lab/ui/Button';
import { ViewPanel } from '@/components/layout-lab/steps/ArchetypeStep';
import { useCachedArtifacts } from '@/components/layout-lab/labArtifactCache';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import { labHref } from '@/lib/shell/labRoute';
import { goInLab } from '../labNav';
import type { CardProps } from './cardTypes';

export function EntityStepCard({ t, params }: CardProps<'entity-step'>) {
  const { catalogId, entityId, step } = params;
  const spec = getCatalogPipeline(catalogId)?.steps.find((s) => s.label === step) ?? null;
  const cache = useCachedArtifacts(spec ? catalogId : undefined, entityId);
  const art = cache.arts.find((a) => a.entityId === entityId && a.step === step);
  const muted = { margin: 0, fontSize: 'var(--lab-fs-sm)', color: t.muted } as const;
  const open = () => goInLab(labHref({ catalogId, entityId, step, view: 'production', tab: 'catalogs' }));

  return (
    <div data-testid="studio-entity-step" style={{ display: 'grid', gap: 'var(--lab-s2)', minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--lab-s2)', flexWrap: 'wrap' }}>
        <MicroLabel mono tone="muted">{catalogId} · {entityId} · {step}</MicroLabel>
        {spec && <Button data-testid="studio-entity-step-open" onClick={open}>Open in Production</Button>}
      </div>
      {!spec && <p style={muted}>The {catalogId} pipeline has no step named {step}.</p>}
      {spec && cache.loading && !cache.loaded && <LoadingRow variant="inline" label="Reading the stored step…" />}
      {spec && cache.error && <p role="alert" style={{ ...muted, color: t.bad }}>The stored step could not be read ({cache.error}).</p>}
      {spec && cache.loaded && !art && <p style={muted}>Nothing is stored for this step yet.</p>}
      {spec && art && <ViewPanel t={t} view={spec.view} data={art.data} />}
    </div>
  );
}
