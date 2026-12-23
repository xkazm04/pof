/**
 * An empty /story takes a story file. The route is stood in for by its own importer (`importStoryGraph`), so the words
 * the page shows are read from the refusals the route really gives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readRefusal } from '@/components/story/importRefusal';
import { importStoryGraph } from '@/lib/story/importer';
import { generateStoryGraph } from '@/lib/story/fixtures';
import { useActiveGameStore } from '@/stores/activeGameStore';

vi.mock('@/components/story/orrery/OrreryView', () => ({ OrreryView: ({ activeKey }: { activeKey?: string }) => <p data-testid="drawn">{activeKey}</p> }));

import { StoryMap } from '@/components/story/StoryMap';

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const refuse = (error: string, status = 400) => reply({ success: false, error }, status);

/** The two routes over a store that starts empty. `door` answers instead of the importer, once per entry. */
function serve(door: (() => Response | Promise<Response>)[] = []) {
  const stored: { id: string; project: string; graphId: string; name: string; hash: string; nodeCount: number; graph: unknown }[] = [];
  const sent: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/story/graphs' && init?.method === 'POST') {
      sent.push(String(init.body));
      const instead = door.shift();
      if (instead) return instead();
      const read = importStoryGraph(String(init.body));
      if (!read.ok) return refuse(read.error);
      const g = read.data.graph;
      stored.push({ id: `${g.project}::${g.graphId}`, project: g.project, graphId: g.graphId, name: g.project, hash: 'h', nodeCount: g.nodes.length, graph: g });
      return reply({ success: true, data: { status: 'created' } }, 201);
    }
    if (url === '/api/story/graphs') return reply({ success: true, data: stored });
    if (url.startsWith('/api/story/graphs/')) return reply({ success: true, data: stored[0] });
    return reply({ success: true, data: [] });
  }));
  return sent;
}

const file = (text: string, name = 'season.json') => Object.assign(new File([text], name, { type: 'application/json' }), { text: async () => text });
const good = () => JSON.stringify(generateStoryGraph({ nodes: 12, project: 'ember', graphId: 's1' }));
const choose = async (f: File) => { await act(async () => { fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [f] } }); }); };
const open = async () => { render(<StoryMap />); await screen.findByText(/No stor/); };

beforeEach(() => window.history.replaceState(null, '', '/story?g=pof'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  useActiveGameStore.getState().setGame('pof');
  window.history.replaceState(null, '', '/');
});

describe('an empty /story', () => {
  it('offers a file, not an API call', async () => {
    serve();
    await open();
    expect(document.body.textContent).not.toMatch(/POST|\/api\//);
    const picker = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Import a story' }));
    expect(picker).toHaveBeenCalledTimes(1);
  });

  it('sends the file as it is, draws the story and hands the focus on', async () => {
    const sent = serve();
    await open();
    const text = good();
    await choose(file(text));
    expect((await screen.findByTestId('drawn')).textContent).toBe('ember::s1');
    expect(sent).toEqual([text]);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('says which file it is sending, and takes no second one meanwhile', async () => {
    let answer = (_: Response) => {};
    serve([() => new Promise<Response>((r) => { answer = r; })]);
    await open();
    await choose(file(good()));
    expect(screen.getByRole('status').textContent).toBe('Importing season.json…');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Importing/ }).disabled).toBe(true);
    await act(async () => { answer(refuse('busy', 500)); });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Choose another file' }).disabled).toBe(false);
  });

  it('names the file that was refused and every reason, and takes the corrected one', async () => {
    serve();
    await open();
    const broken = JSON.parse(good());
    delete broken.nodes;
    broken.entries = [];
    await choose(file(JSON.stringify(broken)));
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('season.json was not imported');
    expect([...alert.querySelectorAll('li')].map((l) => l.textContent!.split(':')[0]).sort()).toEqual(['entries', 'nodes']);
    await choose(file(good()));
    expect(await screen.findByTestId('drawn')).toBeTruthy();
  });

  it('a file that is not JSON is refused here and never sent', async () => {
    const sent = serve();
    await open();
    await choose(file('# My story', 'notes.md'));
    expect(screen.getByRole('alert').textContent).toContain('notes.md was not importedThis file is not JSON');
    expect(sent).toEqual([]);
  });

  it('a server that fails offers Retry with the same file', async () => {
    const sent = serve([() => { throw new Error('Failed to fetch'); }]);
    await open();
    await choose(file(good()));
    expect(screen.getByRole('alert').textContent).toContain('Could not import the story: Failed to fetch');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })); });
    expect(await screen.findByTestId('drawn')).toBeTruthy();
    expect(sent).toHaveLength(2);
  });
});

describe('the words of a refusal', () => {
  const refusal = (change: (g: Record<string, unknown>) => void) => {
    const g = JSON.parse(good());
    change(g);
    const read = importStoryGraph(g);
    if (read.ok) throw new Error('the importer took it');
    return readRefusal(read.error);
  };

  it('variables that cannot be read are said first', () => {
    const r = refusal((g) => { g.variables = [{ name: 'trust' }]; });
    expect(r.headline).toBe('The variables of this story cannot be read, so nothing was imported.');
    expect(r.reasons.length).toBeGreaterThan(0);
    expect(r.reasons.every((x) => x.startsWith('variables[0]'))).toBe(true);
  });

  it('a long list says how many more there are', () => {
    const r = refusal((g) => { g.nodes = Array.from({ length: 20 }, () => ({})); });
    expect(r.reasons).toHaveLength(13);
    expect(r.reasons[12]).toMatch(/^and \d+ more$/);
  });

  it('a changed file and an older revision are the file’s fault; a busy server is not', () => {
    expect(readRefusal('declared contentHash sha256:a does not match the content (sha256:b)')).toMatchObject({ retry: false, headline: expect.stringContaining('changed after it was exported') });
    const older = readRefusal('revision 1 is older than the stored revision 3; revision is monotonic');
    expect(older).toMatchObject({ retry: false, reasons: ['revision 1 is older than the stored revision 3; revision is monotonic'] });
    expect(readRefusal('Request failed (HTTP 502)')).toEqual({ headline: 'Could not import the story: Request failed (HTTP 502)', reasons: [], retry: true });
  });
});
