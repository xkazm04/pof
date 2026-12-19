/**
 * The Decision Studio's pictures in the Floor Plan hall (spark decide-to-floor-plan WP2): a picked decision shows its
 * winning variant (cover thumbnail or a Live chip, "Picked B · round 3", Open in Decide), an exploring one its live
 * round as tiles that open in the third layer with Pick this (the body /decide sends, with the page token), drafts
 * drawn through the shared Markdown parser, a failed media read falling back to text silently, and the top move's
 * choices posting once per click.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { DimensionMedia } from '@/lib/decision-studio/media';
import { FloorPlan } from '@/components/layout-lab/game/floorplan';
import { useOnceRunner } from '@/components/layout-lab/game/floorplan/hall/TopMove';
import { resetStudioMedia } from '@/components/layout-lab/game/floorplan/hall/useStudioMedia';
import { DIMENSIONS, snapshot } from './fixture';

const file = (n: string) => `/api/games/lanternfall/studio/file/ex-1/r-2/${n}`;
const MEDIA: Record<string, DimensionMedia> = {
  'vision.pitch': {
    explorationId: 'ex-p', state: 'picked',
    picked: { variantId: 'v-b', label: 'B', kind: 'image', summary: 'Lanterns over **wet** stone', thumb: file('b.png'), round: 3 },
  },
  'vision.scope': {
    explorationId: 'ex-s', state: 'picked',
    picked: { variantId: 'v-s', label: 'A', kind: 'spike', summary: 'A playable cut', entry: file('index.html'), round: 1 },
  },
  'ship.price': {
    explorationId: 'ex-t', state: 'picked',
    picked: { variantId: 'v-t', label: 'C', kind: 'text', summary: 'Free', round: 1 },
  },
  'vision.audience': {
    explorationId: 'ex-a', state: 'exploring',
    current: {
      roundId: 'r-2', n: 2, variants: [
        { variantId: 'v-1', label: 'A', kind: 'image', summary: 'Night *market* crowd', thumb: file('a.png'), recommended: true },
        { variantId: 'v-2', label: 'B', kind: 'spike', summary: 'A live spike', entry: file('spike.html') },
        { variantId: 'v-3', label: 'C', kind: 'text', summary: 'Puzzle fans' },
      ],
    },
  },
};

type Reply = { status: number; body: unknown };
const okR = (data: unknown): Reply => ({ status: 200, body: { success: true, data } });

function stub(media: () => Reply) {
  const snap = snapshot({
    dimensions: { ...DIMENSIONS, 'vision.audience': { ...DIMENSIONS['vision.audience'], proposal: 'Adults who like **slow** mysteries' } },
  });
  const fn = vi.fn((url: string, init?: RequestInit) => {
    void init;
    let r: Reply;
    if (url.endsWith('/status/gate')) r = okR({ token: 'tok-1', expiresAt: Date.now() + 600_000 });
    else if (url.endsWith('/status/actions')) r = okR({ inboxId: 'i-1', snapshotAt: 'now' });
    else if (url.endsWith('/status')) r = okR(snap);
    else if (url.endsWith('/studio/media')) r = media();
    else if (url.endsWith('/studio/submit')) r = okR({ exploration: { id: 'ex-a' } });
    else r = { status: 404, body: { success: false, error: 'unexpected' } };
    return Promise.resolve({ status: r.status, json: () => Promise.resolve(r.body) });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
const calls = (fn: ReturnType<typeof stub>, end: string) => fn.mock.calls.filter(([u]) => String(u).endsWith(end));
const mount = () => render(<FloorPlan gameId="lanternfall" title="Lanternfall" fallback={<p>facts</p>} />);
const media = () => okR({ format: 'pof.studio-media/1', gameId: 'lanternfall', dimensions: MEDIA });

beforeAll(() => { Element.prototype.scrollIntoView = () => {}; });
beforeEach(() => { window.localStorage.clear(); resetStudioMedia(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Studio media in the hall', () => {
  it('a draft row draws its Markdown and its live round; a tile opens the variant and Pick this posts the /decide body', async () => {
    const fn = stub(media);
    mount();
    const row = (await screen.findByTestId('fp-home')).querySelector('[data-dimension="vision.audience"]') as HTMLElement;
    expect(row.querySelector('.fp-qrow-draft strong')?.textContent).toBe('slow');
    const strip = await within(row).findByTestId('fp-vstrip-vision.audience');
    expect(strip.querySelectorAll('.fp-vtile')).toHaveLength(3);
    expect(strip.querySelector('img')?.getAttribute('src')).toBe(file('a.png'));
    // one read for the whole hall, not one per part
    expect(calls(fn, '/studio/media')).toHaveLength(1);

    fireEvent.click(within(strip).getByRole('button', { name: 'Variant B: A live spike' }));
    const dialog = await screen.findByTestId('fp-variant-dialog');
    const frame = dialog.querySelector('iframe');
    expect(frame?.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame?.getAttribute('src')).toBe(file('spike.html'));
    expect(within(dialog).getByRole('link', { name: 'Open in Decide' }).getAttribute('href')).toBe('/decide?g=lanternfall&d=vision.audience');
    const pick = within(dialog).getByRole('button', { name: 'Pick this' });
    fireEvent.click(pick);
    fireEvent.click(pick);
    await waitFor(() => expect(screen.queryByTestId('fp-variant-dialog')).toBeNull());
    const posts = calls(fn, '/studio/submit');
    expect(posts).toHaveLength(1);
    const init = posts[0][1] as RequestInit;
    expect(JSON.parse(String(init.body))).toEqual({ explorationId: 'ex-a', verdicts: [], pickVariantId: 'v-2' });
    expect((init.headers as Record<string, string>)['x-poof-gate']).toBe('tok-1');
    await waitFor(() => expect(calls(fn, '/studio/media').length).toBe(2));
  });

  it('the charter shows each picked decision at row size, and the decision page at 96 px with its chip and Open in Decide', async () => {
    stub(media);
    mount();
    await screen.findByTestId('fp-plan');
    fireEvent.click(screen.getByRole('button', { name: /^Open Vision:/ }));
    const charter = await screen.findByTestId('fp-charter');
    const pitch = await within(charter).findByTestId('fp-sthumb-vision.pitch');
    expect(pitch.getAttribute('data-size')).toBe('sm');
    expect(pitch.querySelector('.fp-sthumb-chip')?.textContent).toBe('Picked B · round 3');
    expect(within(pitch).getByRole('link', { name: 'Open Pitch in Decide' }).getAttribute('href')).toBe('/decide?g=lanternfall&d=vision.pitch');
    // a spike with no still: the Live chip
    expect(within(charter).getByTestId('fp-sthumb-vision.scope').querySelector('.fp-sthumb-live')?.textContent).toBe('Live');
    expect(within(charter).getByTestId('fp-vstrip-vision.audience').getAttribute('data-compact')).toBe('true');
    // a text pick adds nothing to its row: the row already says the answer
    expect(within(charter).queryByTestId('fp-sthumb-ship.price')).toBeNull();

    fireEvent.click(within(charter).getByRole('button', { name: /^Pitch · Confirmed:/ }));
    const thumb = await within(await screen.findByTestId('fp-decision-media')).findByTestId('fp-sthumb-vision.pitch');
    expect(thumb.getAttribute('data-size')).toBe('lg');
    expect(thumb.querySelector('img')?.getAttribute('src')).toBe(file('b.png'));
    expect(thumb.querySelector('img')?.getAttribute('alt')).toBe('Picked B · round 3: Lanterns over wet stone');
    expect(within(thumb).getByRole('link', { name: 'Open in Decide' })).toBeTruthy();
  });

  it('a failed or foreign media read leaves the hall as text, with no error shown', async () => {
    stub(() => ({ status: 500, body: { success: false, error: 'boom' } }));
    mount();
    const home = await screen.findByTestId('fp-home');
    await waitFor(() => expect(home.querySelector('[data-dimension="vision.audience"]')).toBeTruthy());
    expect(document.querySelector('.fp-vstrip, .fp-sthumb')).toBeNull();
    expect(screen.queryByText(/boom/)).toBeNull();
    cleanup(); resetStudioMedia();
    stub(() => okR({ format: 'pof.studio-media/1', gameId: 'another-game', dimensions: MEDIA }));
    mount();
    await screen.findByTestId('fp-home');
    await new Promise((r) => setTimeout(r, 20));
    expect(document.querySelector('.fp-vstrip, .fp-sthumb')).toBeNull();
  });
});

describe('the top move posts once per click', () => {
  it('a second run while the first post is in flight is dropped', async () => {
    let resolve: () => void = () => {};
    const post = vi.fn(() => new Promise<{ ok: true; data: { inboxId: string; snapshotAt: string } }>((r) => {
      resolve = () => r({ ok: true, data: { inboxId: 'i', snapshotAt: 'now' } });
    }));
    const { result } = renderHook(() => useOnceRunner(post));
    let first: Promise<boolean> = Promise.resolve(false);
    let second: Promise<boolean> = Promise.resolve(true);
    act(() => {
      first = result.current.run('choice:A', { kind: 'answer', problemId: 'p', choice: 'A' });
      second = result.current.run('choice:A', { kind: 'answer', problemId: 'p', choice: 'A' });
    });
    expect(await second).toBe(false);
    expect(result.current.busy).toBe('choice:A');
    await act(async () => { resolve(); await first; });
    expect(post).toHaveBeenCalledTimes(1);
    expect(result.current.busy).toBeNull();
  });
});
