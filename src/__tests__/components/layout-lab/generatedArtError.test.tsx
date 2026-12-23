// @vitest-environment jsdom
/**
 * A gallery step reads the art generated for it before a produce can use it. A read that failed looked the same
 * as "no art": the next produce recorded colour swatches while the real art was on disk, and nothing said why.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
import { ArchetypeStep } from '@/components/layout-lab/steps/ArchetypeStep';
import { ItemIcon2D } from '@/components/layout-lab/steps/ItemArt';
import { useLabPipelineStore } from '@/components/layout-lab/labPipelineStore';
import { LAB_THEMES } from '@/components/layout-lab/theme';
import { selected } from '@/lib/catalog/acceptance/dataCheckers';
import type { StepSpec } from '@/lib/catalog/stepSpec';
import type { LabEntity } from '@/components/layout-lab/useLabCatalogData';

const t = LAB_THEMES[0];
const entity: LabEntity = { id: 'v1', name: 'Fire Impact', lifecycle: 'planned', data: {} };
const gallery = (over: Partial<StepSpec> = {}): StepSpec => ({
  archetype: 'gallery', label: 'Icon 2D Art', view: { kind: 'gallery', field: 'selected', candidates: 4 },
  produce: () => ({ data: { selected: 0 } }), accept: selected('selected', 'chosen'), ...over,
} as StepSpec);

let down = true;
beforeEach(() => {
  down = true;
  useLabPipelineStore.setState({ byEntity: {} });
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (/visual-gen\/(icons|assets)/.test(String(url)) && down) return { ok: false, status: 500, json: async () => ({ success: false, error: 'art folder is locked' }) };
    return { ok: true, status: 200, json: async () => ({ success: true, data: { icons: [], assets: [] } }) };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe.each([
  ['a 2D gallery', () => <ArchetypeStep t={t} entity={entity} step="Icon 2D Art" spec={gallery()} catalogId="vfx" />],
  ['a 3D gallery', () => <ArchetypeStep t={t} entity={entity} step="Mesh" spec={gallery({ genCandidates: { needsAssets: true, assetKind: '3d', build: () => [] } } as Partial<StepSpec>)} catalogId="vfx" />],
  ['the Items icon gallery', () => <ItemIcon2D t={t} entity={{ ...entity, id: 'item-1' }} step="Icon 2D Art" />],
])('%s', (_name, ui) => {
  it('says the art could not be read and what a produce would record; Retry clears it', async () => {
    render(ui());
    const line = await screen.findByText(/art folder is locked/);
    expect(line.textContent).toMatch(/placeholders/);
    down = false;
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(screen.queryByText(/art folder is locked/)).toBeNull());
  });
});
