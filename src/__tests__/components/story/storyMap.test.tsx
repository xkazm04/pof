/**
 * /story over stored stories: which bodies it reads, which story it opens on, and what a story that
 * cannot be read costs. The Orrery is stubbed (canvas); what it is handed is asserted instead.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { OrreryViewProps } from '@/components/story/orrery/OrreryView';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { useGamesListStore } from '@/stores/gamesListStore';

vi.mock('@/components/story/orrery/OrreryView', () => ({
  OrreryView: ({ datasets, options, activeKey, onActiveKeyChange }: OrreryViewProps) => (
    <div>
      <p data-testid="drawn">{activeKey}</p>
      {(options ?? datasets).map((o) => (
        <button key={o.key} type="button" onClick={() => onActiveKeyChange?.(o.key)}>{o.label}</button>
      ))}
    </div>
  ),
}));

import { StoryMap } from '@/components/story/StoryMap';

const story = (project: string) => ({ id: `${project}::main`, project, graphId: 'main', name: `${project} story`, hash: 'h', nodeCount: 2 });
type Body = 'ok' | 'broken' | Promise<unknown>;

function serve(stories: Record<string, Body>) {
  const list = Object.keys(stories).map(story);
  const bodies: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/story/graphs') return new Response(JSON.stringify({ success: true, data: list }));
    // The games list and anything else the page's shell reads.
    if (!url.startsWith('/api/story/graphs/')) return new Response(JSON.stringify({ success: true, data: [] }));
    const project = new URL(url, 'http://x').searchParams.get('project')!;
    bodies.push(project);
    const body = stories[project];
    if (body instanceof Promise) await body;
    return new Response(JSON.stringify(body === 'broken' ? { success: false, error: 'bad JSON on disk' } : { success: true, data: { ...story(project), graph: {} } }));
  }));
  return bodies;
}

const pick = async (project: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${project} story`) })); }); };

beforeEach(() => window.history.replaceState(null, '', '/story?g=pof'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useActiveGameStore.getState().setGame('pof');
  useGamesListStore.setState({ status: 'idle', registered: [], error: null });
  window.history.replaceState(null, '', '/');
});

describe('the /story page', () => {
  it('has a tab title and one page heading', async () => {
    serve({ alpha: 'ok' });
    const page = await import('@/app/story/page');
    expect((page as { metadata?: { title?: string } }).metadata?.title).toBe('Story map · Poof');
    render(<page.default />);
    await screen.findByTestId('drawn');
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Story map']);
  });
});

describe('/story over stored stories', () => {
  it('reads one body to draw the page, offers every story, and reads another only when it is picked', async () => {
    const bodies = serve({ alpha: 'ok', beta: 'ok', gamma: 'ok' });
    render(<StoryMap />);
    expect((await screen.findByTestId('drawn')).textContent).toBe('alpha::main');
    expect(bodies).toEqual(['alpha']);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['alpha story · 2 nodes', 'beta story · 2 nodes', 'gamma story · 2 nodes']);
    await pick('beta');
    expect(screen.getByTestId('drawn').textContent).toBe('beta::main');
    await pick('alpha');
    expect(screen.getByTestId('drawn').textContent).toBe('alpha::main');
    expect(bodies).toEqual(['alpha', 'beta']);
  });

  it("opens on the active game's own story", async () => {
    serve({ alpha: 'ok', pof: 'ok' });
    render(<StoryMap />);
    expect((await screen.findByTestId('drawn')).textContent).toBe('pof::main');
  });

  it('a story that cannot be read is named, and the next one is drawn', async () => {
    serve({ alpha: 'broken', beta: 'ok' });
    render(<StoryMap />);
    expect((await screen.findByTestId('drawn')).textContent).toBe('beta::main');
    expect(screen.getByRole('alert').textContent).toContain('Could not load alpha story: bad JSON on disk');
  });

  it('a pick that fails keeps the current story and offers Retry', async () => {
    const stories: Record<string, Body> = { alpha: 'ok', beta: 'broken' };
    serve(stories);
    render(<StoryMap />);
    await screen.findByTestId('drawn');
    await pick('beta');
    expect(screen.getByTestId('drawn').textContent).toBe('alpha::main');
    stories.beta = 'ok';
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })); });
    expect(screen.getByTestId('drawn').textContent).toBe('beta::main');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the last pick wins when an earlier one answers late', async () => {
    let release = () => {};
    const slow = new Promise<void>((r) => { release = r; });
    serve({ alpha: 'ok', beta: slow, gamma: 'ok' });
    render(<StoryMap />);
    await screen.findByTestId('drawn');
    await pick('beta');
    expect(screen.getByRole('status').textContent).toBe('Loading beta story…');
    await pick('gamma');
    await act(async () => { release(); await slow; });
    expect(screen.getByTestId('drawn').textContent).toBe('gamma::main');
  });

  it('a Retry answered late does not put the story of the game before on the page', async () => {
    let first = true;
    let letGo = () => {};
    const held = new Promise<void>((r) => { letGo = r; });
    serve({ alpha: held, beta: 'ok' }); // the Retry waits for alpha's body
    const served = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url !== '/api/story/graphs') return served(url);
      if (first) { first = false; return new Response(JSON.stringify({ success: false, error: 'busy' }), { status: 500 }); }
      return served(url);
    }));
    const listed = (id: string) => ({ id, title: id, engine: { kind: 'web' as const }, builtIn: false, root: `D:/games/${id}` });
    useGamesListStore.setState({ status: 'ok', registered: [listed('alpha'), listed('beta')], error: null });
    window.history.replaceState(null, '', '/story?g=alpha');
    useActiveGameStore.getState().setGame('alpha');
    render(<StoryMap />);
    const retry = await screen.findByRole('button', { name: /Retry/ });
    await act(async () => { fireEvent.click(retry); });
    await act(async () => { useActiveGameStore.getState().setGame('beta'); });
    expect((await screen.findByTestId('drawn')).textContent).toBe('beta::main');
    await act(async () => { letGo(); await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.getByTestId('drawn').textContent).toBe('beta::main');
  });

  it('says so only when no story can be read', async () => {
    serve({ alpha: 'broken' });
    render(<StoryMap />);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load story graphs: bad JSON on disk');
  });
});
