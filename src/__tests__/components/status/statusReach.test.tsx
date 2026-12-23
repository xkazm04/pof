/** Every area of /status that scrolls sideways can be reached and scrolled from the keyboard. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';
import { PipelinesView } from '@/components/status/PipelinesView';
import { ModelsView } from '@/components/status/ModelsView';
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

beforeEach(() => {
  _resetArtifactCache();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    let body: unknown = { success: true, data: [] };
    if (String(url).startsWith('/api/model-policy')) body = { success: true, data: [{ taskClass: 'judge', model: 'opus', effort: 'high', source: 'default', note: 'n' }] };
    return { ok: true, status: 200, json: async () => body };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const scrollers = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('*')].filter((e) => e.style.overflowX === 'auto');

describe('/status reach', () => {
  it('a filter label fits its own box, so it is not drawn over the first chip', async () => {
    const { findByRole } = render(<PipelinesView onFocusCatalog={vi.fn()} />);
    for (const by of ['production readiness', 'route', 'engine']) {
      const row = await findByRole('group', { name: `Highlight steps by ${by}` }, { timeout: 30_000 });
      const label = row.querySelector('span') as HTMLElement;
      expect(label.style.width, `${label.textContent} is sized in its own characters`).toMatch(/^\d+ch$/);
      expect(parseInt(label.style.width, 10)).toBeGreaterThanOrEqual(label.textContent!.length);
    }
  });

  it('the Models tab names no internal work item', async () => {
    const { container, findByText } = render(<ModelsView />);
    await findByText(/thinking effort powers each task class/);
    expect(container.textContent).not.toMatch(/\bWS\d/);
  });

  it.each([['Pipelines', () => <PipelinesView onFocusCatalog={vi.fn()} />], ['Models', () => <ModelsView />]])('%s: the sideways scroller has a name and takes focus', async (_name, el) => {
    const { container } = render(el());
    await waitFor(() => expect(scrollers(container).length).toBeGreaterThan(0), { timeout: 30_000 });
    for (const s of scrollers(container)) {
      expect(s.tabIndex).toBe(0);
      expect(s.getAttribute('aria-label')).toBeTruthy();
      expect(s.className).toContain('focus-ring');
    }
  });
});
