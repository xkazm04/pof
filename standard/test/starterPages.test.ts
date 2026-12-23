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
/** A store that refuses what it is given, as a full one does. */
const refusing = vi.hoisted(() => ({ on: false }));

vi.mock('@pof-std/engine-host', async (original) => ({
  ...(await original<typeof import('@pof-std/engine-host')>()),
  connectHost: () => ({
    hello: async () => ({ ok: true, value: { stores: ['host'], tier: 'full' } }),
    ready: () => undefined,
    onLifecycle: () => () => undefined,
    saves: {
      list: async () => ({ ok: true, value: [...store.values()] }),
      get: async (slot: string) => (store.has(slot) ? { ok: true, value: store.get(slot) } : { ok: false, reason: 'missing' }),
      put: async (_store: string, save: Save) => { if (refusing.on) return { ok: false, reason: 'quota' }; store.set(save.slot, JSON.parse(JSON.stringify(save))); return { ok: true, value: save }; },
    },
  }),
}));

/** Answers every call and every read with itself, and a wait with nothing. */
const anything = vi.hoisted(() => {
  const it: unknown = new Proxy(() => undefined, {
    get: (_t, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => 0 : it), apply: () => it, set: () => true,
  });
  return it;
});
/** Whether the renderer hands the game's own pictures back to it, as the real one does. Only jrpg measures them. */
const pictures = vi.hoisted(() => ({ load: false }));
vi.mock('@pof-std/engine-pixi', () => ({
  createPixiRenderer: () => {
    let assets: { load?(id: string): Promise<unknown> } = {};
    const own = {
      stats: () => ({ assetErrors: [] }),
      init: async (_canvas: unknown, given: { assets: typeof assets }) => { assets = given.assets; },
      preload: async (ids: string[]) => { if (pictures.load) for (const id of ids) await assets.load?.(id); },
    };
    return new Proxy(own, { get: (_t, key) => (key === 'then' ? undefined : Reflect.get(own, key) ?? anything) });
  },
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
  refusing.on = false;
  pictures.load = false;
  vi.useFakeTimers();
  for (const target of [window, document]) {
    const add = target.addEventListener.bind(target);
    vi.spyOn(target, 'addEventListener').mockImplementation((type: string, fn: EventListenerOrEventListenerObject, options?: unknown) => {
      listeners.push([target, type, fn]);
      add(type, fn, options as AddEventListenerOptions);
    });
  }
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal('Path2D', class { constructor() { return anything as object; } });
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

it.each([
  ['dating-sim', 'footer', () => import('../starters/dating-sim/main.ts')],
  ['visual-novel', '#instructions', () => import('../starters/visual-novel/main.ts')],
] as const)('%s names no key where a finger points', async (id, place, load) => {
  await open(id, load);
  await settle(500);
  expect(document.querySelector(place)!.textContent).toMatch(/^Tap /);
}, LONG);

describe('the best result of earlier visits', () => {
  const text = (id: string): string => document.querySelector(id)!.textContent!;
  const press = async (key: string, code: string): Promise<void> => {
    const target = document.querySelector('canvas') ?? document.body;
    target.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
    await settle(50);
    target.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, cancelable: true }));
  };
  /** Play badly: the same key again and again until the result is on screen. */
  const lose = async (key: string, code: string, shown: () => boolean): Promise<void> => {
    for (let i = 0; i < 400 && !shown(); i++) { await press(key, code); await settle(1000); }
    expect(shown(), JSON.stringify(state())).toBe(true);
  };
  const keep = (best: object): void => { store.set('auto-1', { slot: 'auto-1', v: 1, payload: { best } }); };

  it('jrpg shows it after a defeat', async () => {
    keep({ standard: 6, mercy: 4 });
    pictures.load = true;
    await open('jrpg', () => import('../starters/jrpg/main.ts'));
    expect(state().best).toBe(6);
    await lose('3', 'Digit3', () => /Defeat/.test(text('#heading')));
    expect(text('#details')).toContain('Best 6 rounds');
  }, LONG);

  it('tactics shows it after a defeat', async () => {
    keep({ day: 5 });
    await open('tactics', () => import('../starters/tactics/main.ts'));
    await lose('e', 'KeyE', () => /Defeat/.test(text('#heading')));
    expect(text('#overlay .tally')).toContain('Best 5 turns');
  }, LONG);

  it('platformer shows it after the hearts run out', async () => {
    keep({ [String((await import('../starters/platformer/theme.ts')).themeFor().id)]: 65 });
    await open('platformer', () => import('../starters/platformer/main.ts'));
    await lose('ArrowRight', 'ArrowRight', () => !document.querySelector<HTMLElement>('#overlay')!.hidden);
    expect(text('#summary')).toContain('Best 1:05');
  }, LONG);

  it('roguelite shows it at the end of a run', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    keep({ shrine: 1 });
    await open('roguelite', () => import('../starters/roguelite/main.ts'));
    await press('ArrowRight', 'ArrowRight');
    await lose('Enter', 'Enter', () => /Victory|Defeat/.test(text('#status')));
    expect(text('#summary')).toContain('Best 0:01');
  }, LONG);

  it('mech says it after a defeat', async () => {
    keep({ [(await import('../starters/mech/theme.ts')).loadTheme().id]: 61 });
    await open('mech', () => import('../starters/mech/main.ts'));
    await lose('d', 'KeyD', () => text('#said').includes('rematch'));
    expect(text('#said')).toContain('Best 61 seconds');
  }, LONG);

  it('detective counts the cases solved', async () => {
    store.set('auto-1', { slot: 'auto-1', v: 1, payload: ['encore', 'a case that was cut'] });
    await open('detective', () => import('../starters/detective/main.ts'));
    expect(state().solved).toEqual(['encore']);
    const act = async (action: string): Promise<void> => { document.querySelector<HTMLButtonElement>(`main [data-action=${action}]`)!.click(); await settle(3000); };
    const pick = async (i: number): Promise<void> => { document.querySelectorAll<HTMLButtonElement>('main [data-pick]')[i]!.click(); await settle(100); await act('confirm'); };
    for (const i of [0, 1, 2]) { await pick(i); await act('back'); }
    await act('accuse');
    const { suspects, bags, theme } = await import('../starters/detective/case.ts');
    const [first] = theme.variants;
    const thief = suspects.indexOf(first!.culprit as never);
    await pick(thief);
    await pick(bags.indexOf(first!.bags[thief] as never));
    expect(text('main')).toContain('Cases solved 2 of 3');
    expect((store.get('auto-1') as Save).payload).toEqual(['encore', 'moon']);
  }, LONG);
});

describe.each([
  ['jrpg', () => import('../starters/jrpg/best.ts')],
  ['mech', () => import('../starters/mech/best.ts')],
  ['platformer', () => import('../starters/platformer/best.ts')],
  ['roguelite', () => import('../starters/roguelite/best.ts')],
  ['tactics', () => import('../starters/tactics/best.ts')],
] as const)('%s keeps its best win', (_id, load) => {
  const visit = async () => {
    const { connectHost } = await import('@pof-std/engine-host');
    const host = connectHost(window, { gameId: 'demo', engineVersion: '1' });
    const best = (await load()).bests(host, { id: 'demo', version: '1.0.0' }, host.hello());
    await settle();
    return best;
  };
  const say = (n: number): string => `${n} turns`;

  it('per preset, across visits, and never a worse one or a loss', async () => {
    const first = await visit();
    expect(first.result('day', 0, say)).toBe('');
    expect(first.result('day', 6, say)).toBe('New best');
    expect(first.result('day', 6, say)).toBe('Best 6 turns');
    expect(first.result('day', 7, say)).toBe('Best 6 turns');
    expect(first.result('night', 5, say)).toBe('New best');
    await settle();
    const second = await visit();
    expect([second.of('day'), second.of('night'), second.of('dusk')]).toEqual([6, 5, 0]);
    expect(second.result('day', 0, say)).toBe('Best 6 turns');
  });

  it('and says when the store did not take it', async () => {
    refusing.on = true;
    const best = await visit();
    const unsaved = vi.fn();
    best.result('day', 6, say, unsaved);
    await settle();
    expect(unsaved).toHaveBeenCalledWith('New best, not saved');
    refusing.on = false;
    unsaved.mockClear();
    best.result('day', 5, say, unsaved);
    await settle();
    expect(unsaved).not.toHaveBeenCalled();
  });

  it('skips a save it cannot read', async () => {
    for (const payload of [null, [], 'x', { best: { day: 'six', night: -1 } }]) {
      store.set('auto-1', { slot: 'auto-1', v: 1, payload });
      const best = await visit();
      expect([best.of('day'), best.of('night')]).toEqual([0, 0]);
    }
  });
});
