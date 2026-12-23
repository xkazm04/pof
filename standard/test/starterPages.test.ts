// @vitest-environment jsdom
/**
 * The page side of the story starters, played in a page without pictures: what is on screen, where the keyboard is,
 * and what the host is asked to save. The host is a stand-in whose store outlives a "reload" (a fresh import).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Save { slot: string; v: number; gameRev: string; payload: unknown }
const store = vi.hoisted(() => new Map<string, unknown>());

vi.mock('@pof-std/engine-host', async (original) => ({
  ...(await original<typeof import('@pof-std/engine-host')>()),
  connectHost: () => ({
    hello: async () => ({ ok: true, value: { stores: ['host'], tier: 'full' } }),
    ready: () => undefined,
    onLifecycle: () => () => undefined,
    saves: {
      list: async () => ({ ok: true, value: [...store.values()] }),
      get: async (slot: string) => (store.has(slot) ? { ok: true, value: store.get(slot) } : { ok: false, reason: 'missing' }),
      put: async (_store: string, save: Save) => { store.set(save.slot, JSON.parse(JSON.stringify(save))); return { ok: true, value: save }; },
    },
  }),
}));

const LONG = 60_000;
const listeners: Array<[EventTarget, string, EventListenerOrEventListenerObject]> = [];
const settle = async (ms = 0): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
const state = (): Record<string, unknown> => (window as unknown as { __game: { state(): Record<string, unknown> } }).__game.state();

/** Load a starter's page the way a reload does: its own markup, a fresh copy of its code, the same host store. */
async function open(id: string, load: () => Promise<unknown>): Promise<void> {
  for (const [target, type, fn] of listeners.splice(0)) target.removeEventListener(type, fn);
  vi.resetModules();
  const html = readFileSync(join(import.meta.dirname, '../starters', id, 'index.html'), 'utf8');
  document.body.innerHTML = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, '');
  await load();
  await settle(50);
}

beforeEach(() => {
  store.clear();
  vi.useFakeTimers();
  for (const target of [window, document]) {
    const add = target.addEventListener.bind(target);
    vi.spyOn(target, 'addEventListener').mockImplementation((type: string, fn: EventListenerOrEventListenerObject, options?: unknown) => {
      listeners.push([target, type, fn]);
      add(type, fn, options as AddEventListenerOptions);
    });
  }
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  // Drawing goes nowhere: every canvas call answers with something that can be called or read again.
  const nothing: unknown = new Proxy(() => undefined, { get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : nothing), apply: () => nothing, set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => nothing) as never;
  Element.prototype.animate = (() => ({ finished: Promise.resolve(), cancel: () => undefined, finish: () => undefined })) as never;
  document.getAnimations = () => [];
  Element.prototype.scrollIntoView = () => undefined;
  Element.prototype.scrollTo = (() => undefined) as never;
  window.scrollTo = (() => undefined) as never;
  HTMLImageElement.prototype.decode = async () => undefined;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('story-rpg keeps the endings a player found', () => {
  it('after the theme or story changed since the save', async () => {
    const load = () => import('../starters/story-rpg/main.ts');
    store.set('auto-1', { slot: 'auto-1', v: 1, gameRev: 'the hash of an older story', payload: ['s-11', 's-12', 'gone'] });
    await open('story-rpg', load);
    expect(state().endings).toEqual(['s-11', 's-12']);
  });
});

/** Play with the first choice that is offered until an ending is on screen. */
async function playOn(ended: () => boolean, choices: string): Promise<void> {
  for (let i = 0; i < 40 && !ended(); i++) {
    document.querySelector<HTMLButtonElement>(choices)!.click();
    await settle(700);
  }
  expect(ended()).toBe(true);
}

describe('endings found in an earlier visit', () => {
  it('survival keeps them, and adds the next one', async () => {
    const load = () => import('../starters/survival/main.ts');
    await open('survival', load);
    await playOn(() => state().ending !== null, '#actions button');
    expect(state().endingsFound).toBe(1);
    await open('survival', load);
    expect(state()).toMatchObject({ ending: null, endingsFound: 1 });
  }, LONG);

  it('strategy keeps the most lanterns lit', async () => {
    const load = () => import('../starters/strategy/main.ts');
    store.set('auto-1', { slot: 'auto-1', v: 1, payload: { lanterns: 2 } });
    await open('strategy', load);
    document.querySelector<HTMLButtonElement>('#book')!.click();
    expect(document.querySelector('#pages')!.textContent).toContain('Best 2 / 3');
  }, LONG);

  it('tabletop-rpg keeps the ones its story still has', async () => {
    const load = () => import('../starters/tabletop-rpg/main.ts');
    store.set('auto-1', { slot: 'auto-1', v: 1, payload: ['song', 'lost', 'an ending that was cut'] });
    await open('tabletop-rpg', load);
    expect(state().endings).toEqual(['song', 'lost']);
  }, LONG);
});

/** Reach a button the way Tab does, so `:focus-visible` holds, and press it. */
async function pressWithKeyboard(button: HTMLButtonElement): Promise<void> {
  button.focus();
  button.click();
  await settle(700);
}

describe('the keyboard stays with the choices', () => {
  it.each([
    ['survival', () => import('../starters/survival/main.ts')],
    ['dating-sim', () => import('../starters/dating-sim/main.ts')],
  ] as const)('%s puts it on the next choices after one is made', async (id, load) => {
    await open(id, load);
    await settle(500);
    await pressWithKeyboard(document.querySelector<HTMLButtonElement>('#actions button')!);
    expect(document.activeElement).toBe(document.querySelector('#actions button'));
  }, LONG);
});

it('dating-sim leaves the call ringing while the tab is hidden', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  await open('dating-sim', () => import('../starters/dating-sim/main.ts'));
  const listening = (): boolean => /Listen/.test(document.querySelector('#actions')!.textContent!);
  await playOn(listening, '#actions button');
  const call = state().scene;
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  await settle(60_000);
  expect(state().scene).toBe(call);
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  await settle(10_000);
  expect(state().scene).not.toBe(call);
}, LONG);
