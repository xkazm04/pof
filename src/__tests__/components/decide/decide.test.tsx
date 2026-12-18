/**
 * The Decision Studio page (`src/components/decide/`): one decision per screen with "n of N" stepping (buttons and
 * arrow keys) through the explored decisions; the jump menu's roster groups decisions by area; a blind round hides
 * who made each variant; one pick per decision; ONE gated StudioSubmit carries verdicts + pick and says what it will
 * send; a spike is framed with scripts only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Exploration, Round, Variant } from '@/lib/decision-studio/types';
import { Roster } from '@/components/decide/Roster';
import { Gallery } from '@/components/decide/Gallery';
import { ExplorationView } from '@/components/decide/Stage';
import { DecideApp } from '@/components/decide/DecideApp';
import { draftSummary, emptyDraft } from '@/components/decide/draft';

vi.mock('@/components/layout-lab/fonts', () => ({ labFontVars: '' }));
// Next folds history.pushState into useSearchParams; the test twin re-reads the URL on a `test-nav` event.
vi.mock('next/navigation', async () => {
  const React = await import('react');
  return {
    useSearchParams: () => {
      const [, force] = React.useReducer((x: number) => x + 1, 0);
      React.useEffect(() => {
        const f = () => force();
        window.addEventListener('test-nav', f);
        return () => window.removeEventListener('test-nav', f);
      }, []);
      return new URLSearchParams(window.location.search);
    },
  };
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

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
  areas: [{ id: 'vision', label: 'Vision' }, { id: 'look', label: 'Look' }],
  dimensions: {
    'vision.pitch': { area: 'vision', label: 'Pitch', question: 'What is it?', who: 'ask', state: 'confirmed', answer: 'A siege game' },
    'look.animation': { area: 'look', label: 'Animation', question: 'How does it move?', who: 'propose', state: 'proposed' },
    'look.palette': { area: 'look', label: 'Palette', question: 'Which colours?', who: 'propose', state: 'open' },
  },
} as unknown as StatusSnapshot;

const pressed = (c: HTMLElement, action: string) =>
  [...c.querySelectorAll(`[data-action="${action}"]`)].map((b) => b.getAttribute('aria-pressed'));

describe('Roster (the jump menu)', () => {
  it('groups decisions by area and marks the explored one', () => {
    const { container } = render(<Roster snap={snap} explorations={[exploration()]} seen={{}} onSelect={() => {}} />);
    expect([...container.querySelectorAll('[data-area]')].map((s) => s.getAttribute('data-area'))).toEqual(['look', 'vision']);
    const anim = container.querySelector('[data-dimension="look.animation"]') as HTMLElement;
    expect(anim.getAttribute('data-exploring')).toBe('true');
    expect(anim.querySelector('[data-state="exploring"]')?.textContent).toContain('new round');
    expect(container.querySelector('[data-dimension="look.palette"] [data-state="open"]')).not.toBeNull();
  });
});

describe('DecideApp: one decision per screen, stepped', () => {
  const studio = {
    format: 'pof.studio/1', gameId: 'castra-clausa', requests: [], councilRuns: [],
    explorations: [exploration(), exploration({ id: 'x2', dimension: 'vision.pitch', question: 'What is it?', state: 'picked', rounds: [] })],
  };
  const body = (data: unknown) => new Response(JSON.stringify({ success: true, data }));
  beforeEach(() => {
    window.history.replaceState(null, '', '/decide?g=castra-clausa');
    const push = window.history.pushState.bind(window.history);
    vi.spyOn(window.history, 'pushState').mockImplementation((...a) => { push(...a); window.dispatchEvent(new Event('test-nav')); });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/games') return body({ games: [{ id: 'castra-clausa', title: 'Castra Clausa', builtIn: false }] });
      if (url.endsWith('/status')) return body(snap);
      if (url.endsWith('/studio')) return body(studio);
      if (url === '/api/council/presets') return body({ presets: [] });
      return new Response('{}', { status: 404 });
    }));
  });

  it('opens the first explored decision alone, then steps with Next, Previous and the arrow keys', async () => {
    const { container, findByText, getByLabelText } = await act(async () => render(<DecideApp />));
    await findByText('How does it move?');
    expect(container.querySelectorAll('h1.dc-question').length).toBe(1);
    expect(container.querySelectorAll('[data-exploration]').length).toBe(1);
    expect(container.querySelector('[data-testid="dc-step-count"]')?.textContent).toBe('1 of 2');

    await act(async () => { fireEvent.click(getByLabelText('Next decision')); });
    expect(window.location.search).toContain('d=vision.pitch');
    expect(container.querySelector('h1.dc-question')?.textContent).toBe('What is it?');
    expect(container.querySelector('[data-testid="dc-step-count"]')?.textContent).toBe('2 of 2');
    expect((getByLabelText('Next decision') as HTMLButtonElement).disabled).toBe(true);

    await act(async () => { fireEvent.keyDown(document.body, { key: 'ArrowLeft' }); });
    expect(window.location.search).toContain('d=look.animation');
    expect(container.querySelector('h1.dc-question')?.textContent).toBe('How does it move?');

    await act(async () => { fireEvent.keyDown(document.body, { key: 'ArrowRight' }); });
    expect(window.location.search).toContain('d=vision.pitch');
  });

  it('does not step while typing in the dock', async () => {
    const { findByText, getByLabelText } = await act(async () => render(<DecideApp />));
    await findByText('How does it move?');
    fireEvent.keyDown(getByLabelText('What should the next round try'), { key: 'ArrowRight' });
    expect(window.location.search).not.toContain('d=vision.pitch');
  });
});

describe('Gallery', () => {
  it('hides the source of a blind round until the pick, and shows it otherwise', () => {
    const blind = render(<Gallery gameId="castra-clausa" exploration={exploration()} round={round({ blind: true })} draft={emptyDraft()} onDraft={() => {}} />);
    expect(blind.container.querySelectorAll('[data-testid="variant-source"]').length).toBe(0);
    expect(blind.container.textContent).not.toContain('fable-5-2');
    cleanup();
    const open = render(<Gallery gameId="castra-clausa" exploration={exploration()} round={round()} draft={emptyDraft()} onDraft={() => {}} />);
    expect(open.container.querySelectorAll('[data-testid="variant-source"]').length).toBe(2);
    expect(open.container.querySelectorAll('article.dc-tile').length).toBe(2);
  });

  it('frames a spike with scripts only, never same-origin, at its natural size', () => {
    const r = round({ variants: [variant('vS', 'A', { kind: 'spike', files: ['A/index.html'] })] });
    const { container } = render(<Gallery gameId="castra-clausa" exploration={exploration({ rounds: [r] })} round={r} draft={emptyDraft()} onDraft={() => {}} />);
    const frame = container.querySelector('iframe') as HTMLIFrameElement;
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.getAttribute('src')).toBe('/api/games/castra-clausa/studio/file/x1/r1/A/index.html');
    expect([frame.getAttribute('width'), frame.getAttribute('height')]).toEqual(['560', '720']);
  });
});

describe('ExplorationView', () => {
  it('shows the blind mark on a blind round', () => {
    vi.stubGlobal('fetch', vi.fn());
    const { container } = render(<ExplorationView gameId="castra-clausa" exploration={exploration({ rounds: [round({ blind: true })] })} presets={[]} councilRuns={[]} onChanged={() => {}} />);
    expect(container.querySelector('[data-testid="blind-badge"]')).not.toBeNull();
  });

  it('picking one variant un-picks the other; pressing the picked one clears it', () => {
    vi.stubGlobal('fetch', vi.fn());
    const { container } = render(<ExplorationView gameId="castra-clausa" exploration={exploration()} presets={[]} councilRuns={[]} onChanged={() => {}} />);
    const pick = (i: number) => fireEvent.click(container.querySelectorAll('[data-action="pick"]')[i]);
    pick(0);
    expect(pressed(container, 'pick')).toEqual(['true', 'false']);
    pick(1);
    expect(pressed(container, 'pick')).toEqual(['false', 'true']);
    pick(1);
    expect(pressed(container, 'pick')).toEqual(['false', 'false']);
  });

  it('sends ONE StudioSubmit with verdicts + pick and the page token, saying first what it sends', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) => {
      if (url.endsWith('/status/gate')) return new Response(JSON.stringify({ success: true, data: { token: 'tok-1', expiresAt: Date.now() + 60_000 } }));
      return new Response(JSON.stringify({ success: true, data: { exploration: exploration({ state: 'picked' }), inboxId: 'in-1' } }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const onChanged = vi.fn();
    const { container, getByText } = render(<ExplorationView gameId="castra-clausa" exploration={exploration()} presets={[]} councilRuns={[]} onChanged={onChanged} />);
    const submit = getByText('Submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(container.querySelector('[data-variant="vA"] [data-action="keep"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-variant="vB"] [data-action="pick"]') as HTMLButtonElement);
    expect(container.querySelector('.dc-send-what')?.textContent).toBe('Pick B · keep A');
    expect(submit.disabled).toBe(false);
    await act(async () => { fireEvent.click(submit); });

    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts.length).toBe(1);
    const [url, init] = posts[0] as [string, RequestInit];
    expect(url).toBe('/api/games/castra-clausa/studio/submit');
    expect((init.headers as Record<string, string>)['x-poof-gate']).toBe('tok-1');
    expect(JSON.parse(String(init.body))).toEqual({ explorationId: 'x1', verdicts: [{ variantId: 'vA', verdict: 'keep' }], pickVariantId: 'vB' });
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Floor Plan updated');
  });

  it('refuses to send a pick together with another round', () => {
    vi.stubGlobal('fetch', vi.fn());
    const { container, getByText, getByLabelText } = render(<ExplorationView gameId="castra-clausa" exploration={exploration()} presets={[]} councilRuns={[]} onChanged={() => {}} />);
    fireEvent.click(container.querySelectorAll('[data-action="pick"]')[0]);
    fireEvent.change(getByLabelText('What should the next round try'), { target: { value: 'darker' } });
    expect((getByText('Submit') as HTMLButtonElement).disabled).toBe(true);
    expect(container.textContent).toContain('at a time');
  });
});

describe('question mode: option cards', () => {
  it('a text variant is an option card: title, body, the example image on top, and the Recommended badge', () => {
    const r = round({ variants: [
      variant('vA', 'A', { body: 'Walls first, then the gate.', files: ['A/notes.txt', 'A/example.png'] }),
      variant('vB', 'B', { recommended: true }),
    ] });
    const { container } = render(<Gallery gameId="castra-clausa" exploration={exploration({ rounds: [r] })} round={r} draft={emptyDraft()} onDraft={() => {}} />);
    const cards = container.querySelectorAll('article.dc-option');
    expect(cards.length).toBe(2);
    expect(cards[0].querySelector('.dc-option-title')?.textContent).toBe('Answer A');
    expect(cards[0].querySelector('.dc-option-body')?.textContent).toBe('Walls first, then the gate.');
    expect(cards[0].querySelector('.dc-option-image img')?.getAttribute('src')).toBe('/api/games/castra-clausa/studio/file/x1/r1/A/example.png');
    expect(cards[1].querySelector('img')).toBeNull();
    expect(cards[0].querySelector('[data-testid="recommended-badge"]')).toBeNull();
    expect(cards[1].querySelector('[data-testid="recommended-badge"]')?.textContent).toContain('Recommended');
    expect(container.querySelector('.dc-tiles')?.getAttribute('data-images')).toBe('true');
  });

  it('one click on a card picks it; a click on its controls does not', () => {
    vi.stubGlobal('fetch', vi.fn());
    const { container } = render(<ExplorationView gameId="castra-clausa" exploration={exploration()} presets={[]} councilRuns={[]} onChanged={() => {}} />);
    fireEvent.click(container.querySelector('[data-variant="vA"] [data-action="keep"]') as HTMLElement);
    expect(pressed(container, 'pick')).toEqual(['false', 'false']);
    fireEvent.click(container.querySelector('[data-variant="vB"] .dc-option-title') as HTMLElement);
    expect(pressed(container, 'pick')).toEqual(['false', 'true']);
    expect(container.querySelector('[data-variant="vB"]')?.getAttribute('data-picked')).toBe('true');
    expect(container.querySelector('[data-variant="vB"] [data-testid="pick-tag"]')).not.toBeNull();
    // A second click on the picked card keeps the pick.
    fireEvent.click(container.querySelector('[data-variant="vB"]') as HTMLElement);
    expect(pressed(container, 'pick')).toEqual(['false', 'true']);
  });

  it('keys 1-4 pick option A-D (not while typing); Enter submits with the note, which travels with the pick', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) => {
      if (url.endsWith('/status/gate')) return new Response(JSON.stringify({ success: true, data: { token: 'tok-1', expiresAt: Date.now() + 60_000 } }));
      return new Response(JSON.stringify({ success: true, data: { exploration: exploration({ state: 'picked' }), inboxId: 'in-1' } }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const { container, getByLabelText } = render(<ExplorationView gameId="castra-clausa" exploration={exploration()} presets={[]} councilRuns={[]} onChanged={() => {}} />);
    const note = getByLabelText('A note on this decision (goes with any submit)');
    fireEvent.keyDown(note, { key: '1' });
    expect(pressed(container, 'pick')).toEqual(['false', 'false']);
    fireEvent.keyDown(document.body, { key: '2' });
    expect(pressed(container, 'pick')).toEqual(['false', 'true']);
    fireEvent.keyDown(document.body, { key: '1' });
    expect(pressed(container, 'pick')).toEqual(['true', 'false']);
    fireEvent.keyDown(document.body, { key: '4' });
    expect(pressed(container, 'pick')).toEqual(['true', 'false']);
    fireEvent.change(note, { target: { value: 'but darker' } });
    expect(container.querySelector('.dc-send-what')?.textContent).toBe('Pick A · your note');
    // Enter inside the note field types a newline; on the page it submits.
    fireEvent.keyDown(note, { key: 'Enter' });
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').length).toBe(0);
    await act(async () => { fireEvent.keyDown(document.body, { key: 'Enter' }); });
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts.length).toBe(1);
    expect(JSON.parse(String((posts[0][1] as RequestInit).body))).toEqual({ explorationId: 'x1', verdicts: [], pickVariantId: 'vA', note: 'but darker' });
  });
});

describe('question mode: the fast flow', () => {
  const look = { area: 'look', who: 'propose', state: 'open' };
  const qSnap = {
    areas: [{ id: 'vision', label: 'Vision' }, { id: 'look', label: 'Look' }],
    dimensions: {
      'vision.pitch': { ...look, area: 'vision', label: 'Pitch', question: 'What is it?' },
      'vision.tone': { ...look, area: 'vision', label: 'Tone', question: 'What tone?' },
      'look.animation': { ...look, label: 'Animation', question: 'How does it move?' },
      'look.palette': { ...look, label: 'Palette', question: 'Which colours?' },
    },
  } as unknown as StatusSnapshot;
  const ex = (id: string, dimension: string, question: string, state: Exploration['state'] = 'exploring') =>
    exploration({ id, dimension, question, state, rounds: [round({ id: `r-${id}`, explorationId: id, variants: [variant(`${id}A`, 'A'), variant(`${id}B`, 'B')] })] });
  const studio = {
    format: 'pof.studio/1', gameId: 'castra-clausa', requests: [], councilRuns: [],
    explorations: [
      ex('x1', 'look.animation', 'How does it move?'), ex('x2', 'look.palette', 'Which colours?'),
      ex('x3', 'vision.pitch', 'What is it?'), ex('x4', 'vision.tone', 'What tone?', 'picked'),
    ],
  };
  const body = (data: unknown) => new Response(JSON.stringify({ success: true, data }));
  let fetchMock: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;
  beforeEach(() => {
    const push = window.history.pushState.bind(window.history);
    vi.spyOn(window.history, 'pushState').mockImplementation((...a) => { push(...a); window.dispatchEvent(new Event('test-nav')); });
    fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/games') return body({ games: [{ id: 'castra-clausa', title: 'Castra Clausa', builtIn: false }] });
      if (url.endsWith('/status/gate')) return body({ token: 'tok-1', expiresAt: Date.now() + 60_000 });
      if (url.endsWith('/studio/submit') && init?.method === 'POST') return body({ exploration: studio.explorations[0], inboxId: 'in-1' });
      if (url.endsWith('/status')) return body(qSnap);
      if (url.endsWith('/studio')) return body(studio);
      if (url === '/api/council/presets') return body({ presets: [] });
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  it('counts answered decisions in the top bar and per area in the popover', async () => {
    window.history.replaceState(null, '', '/decide?g=castra-clausa&d=look.animation');
    const { findByText, getByText, container } = await act(async () => render(<DecideApp />));
    await findByText('How does it move?');
    expect(container.querySelector('[data-testid="dc-answered"]')?.textContent).toBe('Answered 1 of 4');
    await act(async () => { fireEvent.click(getByText('All decisions')); });
    const counts = [...container.querySelectorAll('[data-area]')].map((s) => [s.getAttribute('data-area'), s.querySelector('[data-testid="dc-area-count"]')?.textContent]);
    expect(counts).toEqual(expect.arrayContaining([['vision', '1 of 2 answered'], ['look', '0 of 2 answered']]));
  });

  it('after Submit it confirms and goes to the next exploring decision in area order', async () => {
    window.history.replaceState(null, '', '/decide?g=castra-clausa&d=look.animation');
    const { findByText, container } = await act(async () => render(<DecideApp />));
    await findByText('How does it move?');
    fireEvent.click(container.querySelector('[data-variant="x1B"] [data-action="pick"]') as HTMLElement);
    await act(async () => { fireEvent.click(container.querySelector('.dc-btn-primary') as HTMLElement); });
    expect(window.location.search).toContain('d=look.palette');
    expect(container.querySelector('[data-testid="dc-flash"]')?.textContent).toContain('Saved: Animation -> B');
    expect(container.querySelector('h1.dc-question')?.textContent).toBe('Which colours?');
  });

  it('"Skip for now" moves on without sending, wrapping to the first area (picked decisions are skipped)', async () => {
    window.history.replaceState(null, '', '/decide?g=castra-clausa&d=look.palette');
    const { findByText, getByText, container } = await act(async () => render(<DecideApp />));
    await findByText('Which colours?');
    await act(async () => { fireEvent.click(getByText('Skip for now')); });
    expect(window.location.search).toContain('d=vision.pitch');
    expect(container.querySelector('h1.dc-question')?.textContent).toBe('What is it?');
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });
});

describe('draftSummary', () => {
  it('names the pick, verdicts, notes and who makes the next round', () => {
    const ex = exploration();
    expect(draftSummary(ex, emptyDraft())).toBeNull();
    expect(draftSummary(ex, { ...emptyDraft(), verdicts: { vA: 'drop' }, notes: { vA: 'too stiff', vB: 'nice' } })).toBe('Drop A · 2 notes');
    expect(draftSummary(ex, { ...emptyDraft(), direction: 'darker', preset: 'p1' }, () => 'Fable + Astra')).toBe('Next round by Fable + Astra');
  });
});
