import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });

import { StepHistoryPanel } from '@/components/layout-lab/steps/shared/StepHistoryPanel';
import { LAB_THEMES } from '@/components/layout-lab/theme';
import { PRODUCE_DIRECTION_KEY } from '@/lib/catalog/produceDirection';
import { useLabPipelineStore } from '@/components/layout-lab/labPipelineStore';

const t = LAB_THEMES[0];

const rev = (id: number, over: Record<string, unknown> = {}) => ({
  id, catalogId: 'items', entityId: 'e1', step: 'Concept Brief',
  data: { brief: `v${id}` }, ueAssets: [], status: 'pass', tier: 'L0',
  updatedAt: '2026-07-20T10:00:00.000Z', archivedAt: '2026-07-20T11:00:00.000Z', ...over,
});

/** Route responses keyed by method, in the `{success,data}` envelope tryApiFetch unwraps. */
function stubRoutes(get: unknown, post?: unknown) {
  const fn = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: true,
    json: async () => ({ success: true, data: init?.method === 'POST' ? post : get }),
  }));
  vi.stubGlobal('fetch', fn as unknown as typeof fetch);
  return fn;
}

const renderPanel = (onRestored = vi.fn()) => {
  render(<StepHistoryPanel t={t} catalogId="items" entityId="e1" step="Concept Brief" onRestored={onRestored} />);
  return onRestored;
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('<StepHistoryPanel />', () => {
  it('fetches nothing until it is opened', () => {
    const f = stubRoutes([]);
    renderPanel();
    expect(f).not.toHaveBeenCalled();
  });

  it('says plainly when a step has only ever been produced once', async () => {
    stubRoutes([]);
    renderPanel();
    fireEvent.click(screen.getByTestId('step-history-toggle'));
    expect((await screen.findByTestId('step-history-empty')).textContent).toMatch(/only ever been produced once/i);
  });

  it('lists each previous version with the direction that produced it', async () => {
    stubRoutes([
      rev(2, { data: { brief: 'v2', [PRODUCE_DIRECTION_KEY]: { direction: 'grimmer', prompt: 'p' } } }),
      rev(1),
    ]);
    renderPanel();
    fireEvent.click(screen.getByTestId('step-history-toggle'));

    const rows = await screen.findAllByTestId('step-history-row');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('grimmer');
    expect(rows[1].textContent).toMatch(/no direction recorded/i);
  });

  it('restores a version and tells the caller to re-read server truth', async () => {
    const f = stubRoutes([rev(1)], { artifact: { status: 'pass' }, regraded: true, archivedStatus: 'pass' });
    const onRestored = renderPanel();
    fireEvent.click(screen.getByTestId('step-history-toggle'));

    fireEvent.click(await screen.findByTestId('step-history-restore'));
    await waitFor(() => expect(onRestored).toHaveBeenCalled());

    const posted = f.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'POST');
    expect(JSON.parse(String((posted?.[1] as RequestInit).body))).toEqual({ revisionId: 1 });
  });

  it('puts the restored content and its verdict on screen, not only a notice', async () => {
    useLabPipelineStore.setState({
      byEntity: { e1: { 'Concept Brief': { done: true, data: { brief: 'v9', genHistory: ['new'] }, ueAssets: ['/Game/New'], at: '2026-09-28T10:00:00.000Z', status: 'pass' } } },
    });
    stubRoutes([rev(1)], { artifact: { ...rev(1), status: 'fail', reason: 'too short', updatedAt: '2026-10-01T10:00:00.000Z' }, regraded: true, archivedStatus: 'pass' });
    renderPanel();
    fireEvent.click(screen.getByTestId('step-history-toggle'));
    fireEvent.click(await screen.findByTestId('step-history-restore'));
    await screen.findByTestId('step-history-notice');
    expect(useLabPipelineStore.getState().byEntity.e1['Concept Brief'])
      .toMatchObject({ data: { brief: 'v1' }, ueAssets: [], status: 'fail', reason: 'too short' });
    expect(useLabPipelineStore.getState().byEntity.e1['Concept Brief'].data).not.toHaveProperty('genHistory');
    useLabPipelineStore.setState({ byEntity: {} });
  });

  it('reports when the restore re-graded to a DIFFERENT verdict than the archive carried', async () => {
    stubRoutes([rev(1, { status: 'pass' })], { artifact: { status: 'fail' }, regraded: true, archivedStatus: 'pass' });
    renderPanel();
    fireEvent.click(screen.getByTestId('step-history-toggle'));
    fireEvent.click(await screen.findByTestId('step-history-restore'));

    const notice = await screen.findByTestId('step-history-notice');
    expect(notice.textContent).toContain('fail');
    expect(notice.textContent).toContain('pass');
    expect(notice.textContent).toMatch(/re-graded/i);
  });

  it('surfaces a load failure with a retry rather than an empty list', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false, status: 500, json: async () => ({ success: false, error: 'db is down' }),
    })) as unknown as typeof fetch);
    renderPanel();
    fireEvent.click(screen.getByTestId('step-history-toggle'));

    expect(await screen.findByText(/db is down/)).toBeTruthy();
    expect(screen.queryByTestId('step-history-empty')).toBeNull();
  });
});

describe('<StepHistoryPanel /> — compare before restore', () => {
  beforeEach(() => {
    localStorage.clear();
    useLabPipelineStore.setState({
      byEntity: { e1: { 'Concept Brief': { done: true, data: { brief: 'v9' }, ueAssets: [], at: '2026-09-28T10:00:00.000Z' } } },
    });
  });
  afterEach(() => { useLabPipelineStore.setState({ byEntity: {} }); });

  /** GET → the revision list; POST dryRun → the would-grade; POST restore → the restore result. */
  function stubCompareRoutes(list: unknown, dry: unknown, restored: unknown) {
    const fn = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = init?.method === 'POST' ? JSON.parse(String(init.body)) : null;
      const data = !body ? list : body.dryRun ? dry : restored;
      return { ok: true, json: async () => ({ success: true, data }) };
    });
    vi.stubGlobal('fetch', fn as unknown as typeof fetch);
    return fn;
  }
  const posts = (f: ReturnType<typeof vi.fn>) => f.mock.calls
    .filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST')
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)));

  it('diffs the revision against the current output and shows its dry-run re-grade — with zero writes', async () => {
    const f = stubCompareRoutes(
      [rev(2, { status: 'pass' })],
      { regraded: true, wouldStatus: 'fail', wouldTier: 'L0', wouldReason: 'brief too short', archivedStatus: 'pass' },
      { artifact: { status: 'fail' }, regraded: true, archivedStatus: 'pass' },
    );
    renderPanel();
    fireEvent.click(screen.getByTestId('step-history-toggle'));
    fireEvent.click(await screen.findByTestId('step-history-compare'));

    const verdict = await screen.findByTestId('step-history-would-grade');
    expect(verdict.textContent).toContain('WOULD GRADE FAIL — archived as PASS');
    const rows = screen.getAllByTestId('step-history-diff-row');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('brief');
    expect(rows[0].textContent).toContain('v9');
    expect(rows[0].textContent).toContain('v2');

    expect(posts(f)).toEqual([{ revisionId: 2, dryRun: true }]);
  });

  it('[guard] Restore still POSTs {revisionId} only, shows the re-grade notice and calls onRestored', async () => {
    const f = stubCompareRoutes(
      [rev(1, { status: 'pass' })],
      { regraded: true, wouldStatus: 'fail', archivedStatus: 'pass' },
      { artifact: { status: 'fail' }, regraded: true, archivedStatus: 'pass' },
    );
    const onRestored = renderPanel();
    fireEvent.click(screen.getByTestId('step-history-toggle'));
    fireEvent.click(await screen.findByTestId('step-history-restore'));

    await waitFor(() => expect(onRestored).toHaveBeenCalled());
    expect((await screen.findByTestId('step-history-notice')).textContent).toMatch(/re-graded/i);
    expect(posts(f)).toEqual([{ revisionId: 1 }]);
  });
});

describe('<StepHistoryPanel /> compare retry', () => {
  it('Retry after a failed compare re-runs the dry run instead of closing the row', async () => {
    let posts = 0;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => ({
      ok: true,
      json: async () => {
        if (init?.method !== 'POST') return { success: true, data: [rev(1)] };
        posts += 1;
        return posts === 1
          ? { success: false, error: 'dry run down' }
          : { success: true, data: { regraded: true, wouldStatus: 'pass', archivedStatus: 'pass' } };
      },
    })) as unknown as typeof fetch);
    renderPanel();
    fireEvent.click(screen.getByTestId('step-history-toggle'));
    fireEvent.click(await screen.findByTestId('step-history-compare'));
    fireEvent.click(await screen.findByRole('button', { name: /retry/i }));
    await screen.findByTestId('step-history-compare-panel');
    expect(posts).toBe(2);
  });
});

describe('<StepHistoryPanel /> restore failure', () => {
  it('names a failed restore as a restore, and its Retry re-runs the restore', async () => {
    let posts = 0;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => ({
      ok: true,
      json: async () => {
        if (init?.method !== 'POST') return { success: true, data: [rev(1)] };
        posts += 1;
        return posts === 1
          ? { success: false, error: 'disk full' }
          : { success: true, data: { artifact: { status: 'pass' }, regraded: false, archivedStatus: 'pass' } };
      },
    })) as unknown as typeof fetch);
    renderPanel();
    fireEvent.click(screen.getByTestId('step-history-toggle'));
    fireEvent.click(await screen.findByTestId('step-history-restore'));
    const banner = await screen.findByText(/disk full/);
    expect(banner.textContent).toMatch(/restore the version/i);
    expect(banner.textContent).not.toMatch(/load previous versions/i);
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await screen.findByTestId('step-history-notice');
    expect(posts).toBe(2);
  });
});

describe('<StepHistoryPanel /> in-flight and outcome states', () => {
  it('says it is loading, and keeps a live region mounted before any restore', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})) as unknown as typeof fetch);
    renderPanel();
    fireEvent.click(screen.getByTestId('step-history-toggle'));
    expect(screen.getByText(/loading previous versions/i)).toBeTruthy();
    expect(screen.getByTestId('step-history-live').getAttribute('role')).toBe('status');
  });

  it('says a compare is in flight while the dry run is out', async () => {
    let held = false;
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') { held = true; return new Promise(() => {}); }
      return Promise.resolve({ ok: true, json: async () => ({ success: true, data: [rev(1)] }) });
    }) as unknown as typeof fetch);
    renderPanel();
    fireEvent.click(screen.getByTestId('step-history-toggle'));
    fireEvent.click(await screen.findByTestId('step-history-compare'));
    expect(held).toBe(true);
    expect(await screen.findByText(/comparing with the current output/i)).toBeTruthy();
  });
});
