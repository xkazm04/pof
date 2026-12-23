/** Craft gauges that did not load can be loaded again from the banner that says so. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { PipelinesView } from '@/components/status/PipelinesView';
import { _resetArtifactCache } from '@/components/layout-lab/labArtifactCache';

vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});
vi.mock('@/lib/catalog/pipelines/registry.generated', () => ({}));
vi.mock('@/lib/catalog/pipeline-registry', async (importOriginal) => {
  const step = { archetype: 'brief', label: 'Concept Brief', engine: 'Claude', view: { kind: 'prose', field: 'x', emptyText: '' }, produce: () => ({ data: {}, ueAssets: [] }), accept: () => ({ label: 'a', status: 'pass', tier: 'L0', detail: '' }) };
  return { ...(await importOriginal<object>()), allCatalogPipelines: () => [{ catalogId: 'items', steps: [step] }] };
});

let craftOk = false;
let craftReads = 0;
beforeEach(() => {
  _resetArtifactCache();
  craftOk = false;
  craftReads = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    let body: unknown = { success: true, data: [] };
    if (String(url).startsWith('/api/craft-verdicts')) { craftReads += 1; if (!craftOk) body = { success: false, error: 'HTTP 500' }; }
    return { ok: true, status: 200, json: async () => body };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('PipelinesView, a lost craft read', () => {
  it('craft gauges that did not load can be loaded again from the banner that says so', async () => {
    render(<PipelinesView onFocusCatalog={vi.fn()} />);
    const banner = (await screen.findByText(/craft gauges did not load/, {}, { timeout: 30_000 })).closest('[role="status"]') as HTMLElement;
    craftOk = true;
    fireEvent.click(within(banner).getByRole('button', { name: 'Reload map' }));
    await waitFor(() => expect(screen.queryByText(/craft gauges did not load/)).toBeNull());
    expect(craftReads).toBe(2);
  });
});
