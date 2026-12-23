// @vitest-environment jsdom
// The Crate with its story mounted and the picture faked: what the page says and does while the art is on its way.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CrateMarkup } from '@m/crate/CrateMarkup';
import { startStory } from '@m/crate/story';

vi.mock('@m/crate/engine', async (original) => ({
  ...(await original<typeof import('@m/crate/engine')>()),
  Stage: class {
    tex: Record<string, { asp: number }> = {};
    lite = 0;
    gl = { MAX_TEXTURE_SIZE: 0, getParameter: () => 4096 };
    texture(n: string) { this.tex[n] = { asp: 1 }; }
    draw() {}
    project() { return [0, 0]; }
    floor() { return null; }
    dispose() {}
  },
}));
vi.mock('@m/crate/paperInk', () => {
  const made = () => ({ adv: 0.5, capH: 0.7, ratio: 1.4 });
  return { PAPER: '', YEL: '', RED: '', letter: made, crateSide: made, plan: made, browser: made, stamp: made, kept: made, board: made, sign: made, tile: made, gear: made, bar: made, arc: made, rope: made, ring: made };
});

let root: Root;
let stop: () => void = () => undefined;
let opened = 0;
const $ = <E extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<E>(sel)!;
const html = document.documentElement;

/** Mounts the page and starts its story. `art: 'stalled'` never delivers a drawing. */
function open(art: 'here' | 'stalled', hash = '') {
  history.replaceState(null, '', '/what-poof-does/' + hash);
  vi.stubGlobal('fetch', () => (art === 'here' ? Promise.resolve({ ok: true, blob: () => Promise.resolve({}) }) : new Promise(() => undefined)));
  act(() => root.render(<div className="crate"><CrateMarkup stage={<div className="crate-host" />} /></div>));
  stop = startStory({ root: $('.crate'), host: $('.crate-host'), openAgent: () => { opened++; } });
}
const ready = () => vi.waitFor(() => expect(html.classList.contains('ready')).toBe(true), { timeout: 5000 });
const caption = (id: string) => $(`.cap[data-cap="${id}"]`);
const shows = (id: string) => vi.waitFor(() => expect(caption(id).classList.contains('on')).toBe(true), { timeout: 5000 });

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  opened = 0;
  // reduced motion: the story turns pages, so a jump lands at once
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduced-motion'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  window.scrollTo = ((_x: number, y: number) => { Object.defineProperty(window, 'scrollY', { value: y, configurable: true }); window.dispatchEvent(new Event('scroll')); }) as typeof window.scrollTo;
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  Object.defineProperty(html, 'scrollHeight', { value: 13000 + window.innerHeight, configurable: true });
  Object.defineProperty(document, 'fonts', { value: { load: () => Promise.resolve([]) }, configurable: true });
  vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 1, height: 1, close() {} }));
  vi.stubGlobal('Image', class { onload: (() => void) | null = null; onerror = null; removeAttribute() {} set src(_v: string) { queueMicrotask(() => this.onload?.()); } });
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  stop();
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('what a screen reader hears', () => {
  it('a jump says the heading it leads to; scrolling there says nothing', async () => {
    open('here');
    await ready();
    const place = $('#place');
    expect(place.getAttribute('role')).toBe('status');
    expect(place.textContent).toBe('');
    $('.rail a[data-go="4"]').click();
    const heading = caption('4').querySelector('h1,h2,h3')!.textContent!.replace(/\s+/g, ' ').trim();
    expect(heading.length).toBeGreaterThan(3);
    expect(place.textContent).toBe(heading);
    window.scrollTo(0, 0);
    expect(place.textContent).toBe(heading);
  });

  it('a button changes its name or its pressed state, never both', async () => {
    open('here');
    await ready();
    const name = (el: Element) => { const c = el.cloneNode(true) as Element; c.querySelectorAll('[aria-hidden="true"]').forEach((x) => x.remove()); return c.textContent!.trim(); };
    const motion = $('#motion');
    const was = motion.getAttribute('aria-pressed');
    expect(name(motion)).toBe('Motion');
    motion.click();
    expect(name(motion)).toBe('Motion');
    expect(motion.getAttribute('aria-pressed')).not.toBe(was);
    expect(motion.textContent).toMatch(/Motion on$/);
    expect($('#listen').hasAttribute('aria-pressed')).toBe(false);
  });
});

describe('while the art is on its way', () => {
  it('shows the opening words and says it is loading, and the main button already works', async () => {
    open('stalled');
    expect(caption('title').classList.contains('on')).toBe(true);
    expect($('#loading').hidden).toBe(false);
    expect($('#loading').textContent).toMatch(/Loading the picture/);
    $('.mast a[href="#agent"]').click();
    $('.skip').click();
    expect(opened).toBe(2);
    // the words of the later chapters wait: a Tab does not wander into them
    expect(caption('end').inert).toBe(true);
  });

  it('a chapter chosen while the art loads is where the picture opens', async () => {
    let arrive: () => void = () => undefined;
    const art = new Promise<void>((r) => { arrive = r; });
    open('stalled');
    stop();
    vi.stubGlobal('fetch', () => art.then(() => ({ ok: true, blob: () => Promise.resolve({}) })));
    stop = startStory({ root: $('.crate'), host: $('.crate-host'), openAgent: () => undefined });
    $('.rail a[data-go="4"]').click();
    arrive();
    await ready();
    await shows('4');
    expect(caption('title').classList.contains('on')).toBe(false);
  });

  it('a link that names a chapter opens there, and an address changed on the page follows', async () => {
    open('here', '#c5');
    await ready();
    await shows('web');
    expect(caption('title').classList.contains('on')).toBe(false);
    history.replaceState(null, '', '/what-poof-does/#boss3');
    window.dispatchEvent(new Event('hashchange'));
    await shows('boss');
    // an address that names nothing here changes nothing
    history.replaceState(null, '', '/what-poof-does/#constructor');
    window.dispatchEvent(new Event('hashchange'));
    await shows('boss');
  });

  it('a link to #agent opens the agent dialog, as on the phone page', async () => {
    open('here', '#agent');
    await ready();
    expect(opened).toBe(1);
  });

  it('takes the loading line away when the picture is in', async () => {
    open('here');
    await ready();
    expect($('#loading').hidden).toBe(true);
    $('.mast a[href="#agent"]').click();
    expect(opened).toBe(1);
  });
});
