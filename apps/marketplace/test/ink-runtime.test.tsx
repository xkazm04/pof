// @vitest-environment jsdom
// Ink to Life with its runtime mounted: what a keyboard, a phone's Back button and a sliding browser bar do to it.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InkPage } from '@m/ink/InkPage';

let root: Root;
let scrolls: number[] = [];
const $ = <E extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<E>(sel)!;
/** A press as a keyboard makes it: the focus is on the control first. */
const press = (sel: string) => act(() => { const el = $(sel); el.focus(); el.click(); });
const scene = () => $('.viewport').dataset.frame;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  scrolls = [];
  // reduced motion: a jump lands at once, so no test waits for a glide
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduced-motion'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  window.scrollTo = ((_x: number, y: number) => { scrolls.push(y); Object.defineProperty(window, 'scrollY', { value: y, configurable: true }); }) as typeof window.scrollTo;
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  Object.defineProperty(document.documentElement, 'scrollHeight', { value: 15 * 400 + 700, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true, writable: true });
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true, writable: true });
  const svg = SVGElement.prototype as unknown as { getTotalLength: () => number; getPointAtLength: () => { x: number; y: number } };
  svg.getTotalLength = () => 100;
  svg.getPointAtLength = () => ({ x: 0, y: 0 });
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { if (!this.open) return; this.removeAttribute('open'); this.dispatchEvent(new Event('close')); };
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<InkPage frameworks={['Decision story', 'Web action']} />));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('the focus follows the scene', () => {
  it('a tab inside a scene hands the focus to the same tab of the next one', () => {
    press('.thumb[data-goto="2"]');
    expect(scene()).toBe('2');
    press('.beat2 .tabs [data-goto="4"]');
    expect(scene()).toBe('4');
    expect(document.activeElement).toBe($('.beat4 .tabs [data-goto="4"]'));
  });

  it('a control of the picture that leaves with its scene hands the focus to the new title', () => {
    press('.thumb[data-goto="15"]');
    $('.beat15 .agent-link').focus();
    act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })); });
    expect(scene()).toBe('0');
    expect(document.activeElement).toBe($('.beat0 h2'));
  });

  it('Previous reaching the first scene passes the focus to Next, not to nowhere', () => {
    press('#next');
    expect(scene()).toBe('1');
    press('#prev');
    expect(scene()).toBe('0');
    expect(document.activeElement).toBe($('#next'));
  });

  it('the chapter strip keeps its own focus', () => {
    press('.thumb[data-goto="7"]');
    expect(document.activeElement).toBe($('.thumb[data-goto="7"]'));
  });
});

describe('a change of the window', () => {
  const resize = (w: number, h: number) => act(() => { Object.assign(window, { innerWidth: w, innerHeight: h }); window.dispatchEvent(new Event('resize')); });

  it('a browser bar sliding away does not scroll the page under the finger', () => {
    act(() => { window.scrollTo(0, 9 * 400); document.dispatchEvent(new Event('scroll')); });
    scrolls = [];
    resize(390, 760);
    expect(scrolls).toEqual([]);
  });

  it('a new width keeps the scene that was open', () => {
    act(() => { window.scrollTo(0, 9 * 400); document.dispatchEvent(new Event('scroll')); });
    scrolls = [];
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 15 * 300 + 390, configurable: true });
    resize(844, 390);
    expect(scrolls).toEqual([9 * 300]);
  });
});

describe('a phone\'s Back button and the close reading', () => {
  const dialog = () => $<HTMLDialogElement>('#details');
  const layer = () => (history.state as { poofLayer?: number } | null)?.poofLayer;

  it('Back closes the reading and stays on the page', async () => {
    press('#inspect');
    expect(dialog().open).toBe(true);
    expect(layer()).toBeGreaterThan(0);
    history.back();
    await vi.waitFor(() => expect(dialog().open).toBe(false), { timeout: 5000 });
    expect(layer()).toBeUndefined();
  });

  it('closing it from the page, or with Escape, takes its history entry along', async () => {
    for (const close of [() => press('#details .back'), () => press('#details .x'), () => act(() => dialog().close())]) {
      press('#inspect');
      expect(layer()).toBeGreaterThan(0);
      close();
      await vi.waitFor(() => { expect(dialog().open).toBe(false); expect(layer()).toBeUndefined(); }, { timeout: 5000 });
    }
  });
});
