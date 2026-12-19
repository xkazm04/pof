/**
 * The hall's Review, one draft at a time like a /decide question: the draft cut into a lead and marked points by the
 * shared parser (`draftParts`), the Studio round as a gallery (tiles, Recommended, Focus in the third layer, Pick this
 * posting the /decide body once), the winner large once picked, the queue as a foldable rail with a 28 px picture, and
 * a draft with no Studio data drawn as text alone.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { DimensionMedia } from '@/lib/decision-studio/media';
import { FloorPlan } from '@/components/layout-lab/game/floorplan';
import { draftParts, sentences } from '@/components/layout-lab/game/floorplan/hall/ReviewDraft';
import { resetStudioMedia } from '@/components/layout-lab/game/floorplan/hall/useStudioMedia';
import { DIMENSIONS, snapshot } from './fixture';

describe('draftParts', () => {
  it('keeps one sentence as the lead, and cuts a paragraph into a lead and points', () => {
    expect(draftParts('Adults who like slow mysteries')).toEqual({ lead: 'Adults who like slow mysteries', points: '' });
    expect(draftParts('A robot survives. It wakes up angry. Risk: the tone may tire.')).toEqual({
      lead: 'A robot survives.', points: 'It wakes up angry.\nRisk: the tone may tire.',
    });
  });

  it('does not cut after an abbreviation, a number, or inside brackets and quotes', () => {
    expect(sentences('Use a timing cue, e.g. A bell. Then fight.')).toEqual(['Use a timing cue, e.g. A bell.', 'Then fight.']);
    expect(sentences('About 5.3 min (quest 1. Collect Call) per job. Next.')).toEqual(['About 5.3 min (quest 1. Collect Call) per job.', 'Next.']);
    expect(sentences('He says "Stop. Now." and leaves.')).toEqual(['He says "Stop. Now." and leaves.']);
  });

  it('turns an inline (1) (2) (3) list into numbered points under its lead', () => {
    expect(draftParts('Build three schemes and choose: (1) a button, (2) a wheel, and (3) gestures. Pads mapped for all.')).toEqual({
      lead: 'Build three schemes and choose', points: '1) a button\n2) a wheel\n3) gestures.\nPads mapped for all.',
    });
  });

  it('leaves text that already has lines to the parser', () => {
    expect(draftParts('**Works**\n- Risk: slow\n- Cheap')).toEqual({ lead: '', points: '**Works**\n- Risk: slow\n- Cheap' });
  });
});

const file = (n: string) => `/api/games/lanternfall/studio/file/ex-a/r-2/${n}`;
const EXPLORING: DimensionMedia = {
  explorationId: 'ex-a', state: 'exploring',
  current: {
    roundId: 'r-2', n: 2, variants: [
      { variantId: 'v-1', label: 'A', kind: 'image', summary: 'Night market: a crowd under lanterns', thumb: file('a.png'), recommended: true },
      { variantId: 'v-2', label: 'B', kind: 'spike', summary: 'A live spike', entry: file('spike.html') },
      { variantId: 'v-3', label: 'C', kind: 'text', summary: 'Puzzle fans' },
    ],
  },
};
const PICKED: DimensionMedia = {
  explorationId: 'ex-l', state: 'picked',
  picked: { variantId: 'v-b', label: 'B', kind: 'image', summary: 'Search, talk, **deduce**', thumb: file('b.png'), round: 3 },
};

type Reply = { status: number; body: unknown };
const okR = (data: unknown): Reply => ({ status: 200, body: { success: true, data } });

function stub(dimensions: Record<string, DimensionMedia>, submit: () => Promise<Reply> = () => Promise.resolve(okR({}))) {
  const snap = snapshot({
    dimensions: {
      ...DIMENSIONS,
      'vision.audience': { ...DIMENSIONS['vision.audience'], proposal: 'Adults who like slow mysteries. Needs: a quiet hour. Fits the cosy tone.' },
    },
  });
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    void init;
    let r: Reply;
    if (url.endsWith('/status/gate')) r = okR({ token: 'tok-1', expiresAt: Date.now() + 600_000 });
    else if (url.endsWith('/status/actions')) r = okR({ inboxId: 'i-1', snapshotAt: 'now' });
    else if (url.endsWith('/status')) r = okR(snap);
    else if (url.endsWith('/studio/media')) r = okR({ format: 'pof.studio-media/1', gameId: 'lanternfall', dimensions });
    else if (url.endsWith('/studio/submit')) r = await submit();
    else r = { status: 404, body: { success: false, error: 'unexpected' } };
    return { status: r.status, json: () => Promise.resolve(r.body) };
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
const calls = (fn: ReturnType<typeof stub>, end: string) => fn.mock.calls.filter(([u]) => String(u).endsWith(end));

async function openReview() {
  render(<FloorPlan gameId="lanternfall" title="Lanternfall" fallback={<p>facts</p>} />);
  await screen.findByTestId('fp-plan');
  fireEvent.click(screen.getByRole('button', { name: /^Open Vision:/ }));
  const hall = await screen.findByTestId('fp-room-hall');
  fireEvent.click(within(hall).getByRole('button', { name: /^Review \d+ drafts/ }));
  return screen.findByTestId('fp-review');
}

beforeAll(() => { Element.prototype.scrollIntoView = () => {}; });
beforeEach(() => { window.localStorage.clear(); resetStudioMedia(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Review', () => {
  it('draws the draft as a question: kicker, the question as headline, a lead and marked points, the source as meta', async () => {
    stub({});
    const review = await openReview();
    const body = within(review).getByTestId('fp-decision');
    expect(body.getAttribute('data-dimension')).toBe('vision.audience');
    expect(body.getAttribute('data-media')).toBeNull();
    expect(body.querySelector('.fp-rv-kicker')?.textContent).toContain('Audience');
    expect(body.querySelector('.fp-rv-lead')?.textContent).toBe('Adults who like slow mysteries.');
    const points = [...body.querySelectorAll('.fp-rv-points > li')];
    expect(points.map((li) => li.getAttribute('data-tone'))).toEqual(['con', 'pro']);
    expect(within(body).getByTestId('fp-rv-meta').textContent).toContain('drafted by Claude Code');
    expect(within(review).queryByTestId('fp-rv-gallery')).toBeNull();
  });

  it('shows the live round as a gallery; Focus opens the variant; Pick this posts the /decide body once, every Pick disabled meanwhile', async () => {
    let release: () => void = () => {};
    const fn = stub({ 'vision.audience': EXPLORING }, () => new Promise((r) => { release = () => r(okR({ exploration: { id: 'ex-a' } })); }));
    const review = await openReview();
    const gallery = await within(review).findByTestId('fp-rv-gallery');
    expect(gallery.querySelectorAll('.fp-rv-tile')).toHaveLength(3);
    expect(within(gallery).getByTestId('fp-rv-tile-A').getAttribute('data-recommended')).toBe('true');
    expect(gallery.querySelector('img')?.getAttribute('src')).toBe(file('a.png'));
    expect(within(review).getByTestId('fp-decision').getAttribute('data-media')).toBe('true');
    // the queue's 28 px picture for this draft
    expect(within(review).getByTestId('fp-rv-queue').querySelector('.fp-rv-qthumb')?.getAttribute('src')).toBe(file('a.png'));

    fireEvent.click(within(within(gallery).getByTestId('fp-rv-tile-B')).getByRole('button', { name: 'Focus variant B' }));
    const focus = await screen.findByTestId('fp-rv-focus');
    expect(focus.querySelector('iframe')?.getAttribute('sandbox')).toBe('allow-scripts');
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('fp-rv-focus')).toBeNull());
    expect(screen.getByTestId('fp-review')).toBeTruthy(); // Escape closed the dialog, not the review

    const pickC = within(within(gallery).getByTestId('fp-rv-tile-C')).getByRole('button', { name: 'Pick variant C' });
    fireEvent.click(pickC);
    fireEvent.click(pickC);
    await waitFor(() => expect(pickC.textContent).toBe('Sending…'));
    for (const b of within(gallery).getAllByRole('button', { name: /^Pick variant/ })) expect((b as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { release(); });
    const posts = calls(fn, '/studio/submit');
    expect(posts).toHaveLength(1);
    const init = posts[0][1] as RequestInit;
    expect(JSON.parse(String(init.body))).toEqual({ explorationId: 'ex-a', verdicts: [], pickVariantId: 'v-3' });
    expect((init.headers as Record<string, string>)['x-poof-gate']).toBe('tok-1');
    await waitFor(() => expect(calls(fn, '/studio/media').length).toBe(2));
  });

  it('shows a picked winner large with its chip; the queue folds away and a confirm still steps on', async () => {
    const fn = stub({ 'vision.audience': PICKED });
    const review = await openReview();
    const picked = await within(review).findByTestId('fp-rv-picked');
    expect(picked.querySelector('.fp-rv-chip')?.textContent).toBe('Picked B · round 3');
    expect(picked.querySelector('img')?.getAttribute('src')).toBe(file('b.png'));
    expect(within(picked).getByRole('link', { name: /Open in Decide/ }).getAttribute('href')).toBe('/decide?g=lanternfall&d=vision.audience');

    fireEvent.click(within(review).getByRole('button', { name: 'Hide the queue' }));
    expect(within(review).queryByTestId('fp-rv-queue')).toBeNull();
    fireEvent.click(within(review).getByRole('button', { name: 'Show the queue' }));
    expect(within(review).getByTestId('fp-rv-queue')).toBeTruthy();

    await act(async () => { fireEvent.click(within(within(review).getByTestId('fp-controls')).getByRole('button', { name: 'Confirm' })); });
    await waitFor(() => expect(within(review).getByTestId('fp-review-count').textContent).toBe('2 of 4'));
    expect(calls(fn, '/status/actions')).toHaveLength(1);
  });
});
