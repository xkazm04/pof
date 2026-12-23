import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

vi.mock('next/font/google', () => { const f = () => ({ className: 'm' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });

import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@/lib/catalog/pipelines/registry.generated';
import { LAB_THEMES } from '@/components/layout-lab/theme';
import { getStepComponent } from '@/components/layout-lab/steps';
import { ArchetypeStep } from '@/components/layout-lab/steps/ArchetypeStep';
import { catalogManifest } from '@/components/layout-lab/catalogManifest';
import { itemsRegisteredStep } from '@/components/layout-lab/itemsLabelOwner';
import { useLabPipelineStore } from '@/components/layout-lab/labPipelineStore';
import { serverCheckerFor } from '@/lib/catalog/headless';
import { readProduceDirection } from '@/lib/catalog/produceDirection';
import { CATALOG_SECTIONS } from '@/lib/catalog/sections';
import type { LabEntity } from '@/components/layout-lab/useLabCatalogData';

/**
 * What the Items reference walk asks of every step (`e2e/catalog-items-reference.spec.ts`), without a browser: type a
 * direction, produce, pick a candidate where there are some. The data the step leaves is what `useBaseline` sends to the
 * server as it is, so it has to carry the direction as typed and the server's own checker has to grade it pass or deferred.
 */
const t = LAB_THEMES[0];
const seed = CATALOG_SECTIONS.find((s) => s.catalogId === 'items')!.seed()[0]; // the item the walk opens
const entity: LabEntity = { id: seed.id, name: seed.name, lifecycle: 'planned', data: (seed as { data?: unknown }).data };

describe('every Items step, produced on screen', () => {
  beforeEach(() => {
    useLabPipelineStore.setState({ byEntity: {} });
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: true, data: [] }), { headers: { 'content-type': 'application/json' } })));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it.each(catalogManifest('items').steps)('%s leaves the typed direction and a pass or deferred', async (step) => {
    const Bespoke = getStepComponent('items', step);
    const spec = itemsRegisteredStep(step);
    render(Bespoke ? <Bespoke t={t} entity={entity} step={step} /> : <ArchetypeStep t={t} entity={entity} step={step} spec={spec!} catalogId="items" />);
    const stored = () => useLabPipelineStore.getState().byEntity[entity.id]?.[step];

    const direction = `reference ${step}`;
    fireEvent.change(screen.getByTestId('cli-produce-direction'), { target: { value: direction } });
    fireEvent.click(screen.getByTestId('cli-produce-run'));
    await waitFor(() => expect(stored()?.done).toBe(true), { timeout: 3_000 });

    const tile = document.querySelector('button[data-testid^="candidate-"]');
    if (tile) {
      const before = stored();
      fireEvent.click(tile);
      await waitFor(() => expect(stored()).not.toBe(before), { timeout: 3_000 });
    }

    const data = stored()!.data;
    expect(readProduceDirection(data)?.direction).toBe(direction);
    expect(['pass', 'deferred']).toContain(serverCheckerFor('items', step)!(data).status);
  }, 60_000);
});
