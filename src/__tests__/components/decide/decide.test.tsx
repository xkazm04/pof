/**
 * The Decision Studio page's components (`src/components/decide/`): the roster groups decisions by area and marks the
 * explored ones; a blind round hides who made each variant; one pick per exploration; ONE gated StudioSubmit carries
 * verdicts + pick; a spike is framed with scripts only.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Exploration, Round, Variant } from '@/lib/decision-studio/types';
import { Roster } from '@/components/decide/Roster';
import { RoundView } from '@/components/decide/RoundView';
import { ExplorationView } from '@/components/decide/Stage';
import { emptyDraft } from '@/components/decide/draft';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const variant = (id: string, label: string, over: Partial<Variant> = {}): Variant => ({
  id, roundId: 'r1', label, kind: 'text', summary: `Answer ${label}`, verdict: 'none', ...over,
});
const round = (over: Partial<Round> = {}): Round => ({
  id: 'r1', explorationId: 'x1', n: 1, direction: 'Try three looks', by: 'council', blind: false, createdAt: '2026-12-18T00:00:00Z',
  variants: [variant('vA', 'A', { source: { seat: 's1', model: 'claude-fable-5-2', effort: 'high' } }), variant('vB', 'B', { source: { seat: 's2', model: 'gpt-6.3-astra' } })],
  ...over,
});
const exploration = (over: Partial<Exploration> = {}): Exploration => ({
  id: 'x1', gameId: 'castra-clausa', dimension: 'look.animation', question: 'How does it move?', state: 'exploring',
  createdAt: '2026-12-18T00:00:00Z', updatedAt: '2026-12-18T00:00:00Z', rounds: [round()], ...over,
});

const snap = {
  areas: [
    { id: 'vision', label: 'Vision' }, { id: 'look', label: 'Look' },
  ],
  dimensions: {
    'vision.pitch': { area: 'vision', label: 'Pitch', question: 'What is it?', who: 'ask', state: 'confirmed', answer: 'A siege game' },
    'look.animation': { area: 'look', label: 'Animation', question: 'How does it move?', who: 'propose', state: 'proposed' },
    'look.palette': { area: 'look', label: 'Palette', question: 'Which colours?', who: 'propose', state: 'open' },
  },
} as unknown as StatusSnapshot;

describe('Roster', () => {
  it('groups decisions by area and marks the explored one', () => {
    const { container } = render(<Roster snap={snap} explorations={[exploration()]} seen={{}} onSelect={() => {}} />);
    const areas = [...container.querySelectorAll('[data-area]')].map((s) => s.getAttribute('data-area'));
    // The look area holds an unseen round, so it floats above vision.
    expect(areas).toEqual(['look', 'vision']);
    const look = container.querySelector('[data-area="look"]') as HTMLElement;
    const lookRows = [...look.querySelectorAll('button[data-dimension]')].map((b) => b.getAttribute('data-dimension'));
    expect(lookRows).toEqual(['look.animation', 'look.palette']);
    const anim = look.querySelector('[data-dimension="look.animation"]') as HTMLElement;
    expect(anim.getAttribute('data-exploring')).toBe('true');
    expect(anim.querySelector('[data-state="exploring"]')?.textContent).toContain('new round');
    expect(container.querySelector('[data-dimension="look.palette"] [data-state="open"]')).not.toBeNull();
    expect(container.querySelector('[data-dimension="vision.pitch"] [data-state="confirmed"]')?.textContent).toContain('confirmed');
  });

  it('filters to explored decisions only', () => {
    const { container, getByLabelText } = render(<Roster snap={snap} explorations={[exploration()]} seen={{ x1: 1 }} onSelect={() => {}} />);
    fireEvent.click(getByLabelText('Exploring only'));
    expect([...container.querySelectorAll('button[data-dimension]')].map((b) => b.getAttribute('data-dimension'))).toEqual(['look.animation']);
  });
});

describe('RoundView', () => {
  it('hides the source of a blind round until the pick, and shows it otherwise', () => {
    const blind = render(<RoundView gameId="castra-clausa" exploration={exploration()} round={round({ blind: true })} draft={emptyDraft()} onDraft={() => {}} />);
    expect(blind.container.querySelector('[data-testid="blind-badge"]')).not.toBeNull();
    expect(blind.container.querySelectorAll('[data-testid="variant-source"]').length).toBe(0);
    expect(blind.container.textContent).not.toContain('claude-fable-5-2');
    cleanup();
    const open = render(<RoundView gameId="castra-clausa" exploration={exploration()} round={round()} draft={emptyDraft()} onDraft={() => {}} />);
    expect(open.container.querySelector('[data-testid="blind-badge"]')).toBeNull();
    expect(open.container.querySelectorAll('[data-testid="variant-source"]').length).toBe(2);
  });

  it('frames a spike with scripts only, never same-origin', () => {
    const r = round({ variants: [variant('vS', 'A', { kind: 'spike', files: ['A/index.html'] })] });
    const { container } = render(<RoundView gameId="castra-clausa" exploration={exploration({ rounds: [r] })} round={r} draft={emptyDraft()} onDraft={() => {}} />);
    const frame = container.querySelector('iframe') as HTMLIFrameElement;
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(frame.getAttribute('src')).toBe('/api/games/castra-clausa/studio/file/x1/r1/A/index.html');
  });
});

describe('ExplorationView', () => {
  const radios = (c: HTMLElement) => [...c.querySelectorAll('input[type="radio"]')] as HTMLInputElement[];

  it('picking one variant un-picks the other', () => {
    vi.stubGlobal('fetch', vi.fn());
    const { container } = render(<ExplorationView gameId="castra-clausa" exploration={exploration()} presets={[]} councilRuns={[]} onChanged={() => {}} />);
    fireEvent.click(radios(container)[0]);
    expect(radios(container).map((r) => r.checked)).toEqual([true, false]);
    fireEvent.click(radios(container)[1]);
    expect(radios(container).map((r) => r.checked)).toEqual([false, true]);
  });

  it('sends ONE StudioSubmit with verdicts + pick and the page token', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) => {
      if (url.endsWith('/status/gate')) return new Response(JSON.stringify({ success: true, data: { token: 'tok-1', expiresAt: Date.now() + 60_000 } }));
      return new Response(JSON.stringify({ success: true, data: { exploration: exploration({ state: 'picked' }), inboxId: 'in-1' } }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const onChanged = vi.fn();
    const { container, getByText } = render(<ExplorationView gameId="castra-clausa" exploration={exploration()} presets={[]} councilRuns={[]} onChanged={onChanged} />);
    const submit = getByText('Submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    const keepA = container.querySelector('[data-variant="vA"] button[aria-pressed]') as HTMLButtonElement;
    fireEvent.click(keepA);
    expect(keepA.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(radios(container)[1]);
    expect(submit.disabled).toBe(false);
    await act(async () => { fireEvent.click(submit); });

    const posts = fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST');
    expect(posts.length).toBe(1);
    const [url, init] = posts[0] as [string, RequestInit | undefined];
    if (!init) throw new Error('the submit POST carried no init');
    expect(url).toBe('/api/games/castra-clausa/studio/submit');
    expect((init.headers as Record<string, string>)['x-poof-gate']).toBe('tok-1');
    expect(JSON.parse(String(init.body))).toEqual({
      explorationId: 'x1', verdicts: [{ variantId: 'vA', verdict: 'keep' }], pickVariantId: 'vB',
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Floor Plan updated');
  });

  it('refuses to send a pick together with another round', () => {
    vi.stubGlobal('fetch', vi.fn());
    const { container, getByText, getByLabelText } = render(<ExplorationView gameId="castra-clausa" exploration={exploration()} presets={[]} councilRuns={[]} onChanged={() => {}} />);
    fireEvent.click(radios(container)[0]);
    fireEvent.change(getByLabelText('What should the next round try'), { target: { value: 'darker' } });
    expect((getByText('Submit') as HTMLButtonElement).disabled).toBe(true);
    expect(container.textContent).toContain('at a time');
  });
});
