/**
 * The named actions a Poof engine game reads, and the default bindings that produce them.
 *
 * A game never reads a key code or a touch point: it reads `confirm`, `press` (the timing
 * button), `menuUp`... Bindings are data, so a game or a player can rebind without code.
 */

export const ACTIONS = ['confirm', 'cancel', 'press', 'menuUp', 'menuDown', 'menuLeft', 'menuRight', 'pause'] as const;
export type Action = (typeof ACTIONS)[number];

export function isAction(x: unknown): x is Action {
  return typeof x === 'string' && (ACTIONS as readonly string[]).includes(x);
}

/** Where a press came from. `pad` is the Gamepad API. */
export type InputSource = 'touch' | 'mouse' | 'key' | 'pad';

/** `KeyboardEvent.code` -> action. `code` is layout-independent (KeyZ is the same key on QWERTZ). */
export const DEFAULT_KEYS: Readonly<Record<string, Action>> = {
  Space: 'press',
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  KeyZ: 'confirm',
  KeyX: 'cancel',
  Backspace: 'cancel',
  Escape: 'pause',
  KeyP: 'pause',
  ArrowUp: 'menuUp',
  ArrowDown: 'menuDown',
  ArrowLeft: 'menuLeft',
  ArrowRight: 'menuRight',
  KeyW: 'menuUp',
  KeyS: 'menuDown',
  KeyA: 'menuLeft',
  KeyD: 'menuRight',
};

/** Standard-mapping gamepad button index -> action (https://w3c.github.io/gamepad/#remapping). */
export const DEFAULT_PAD_BUTTONS: Readonly<Record<number, Action>> = {
  0: 'press',
  1: 'cancel',
  2: 'confirm',
  9: 'pause',
  12: 'menuUp',
  13: 'menuDown',
  14: 'menuLeft',
  15: 'menuRight',
};

/**
 * An on-screen button: a rectangle in the bound element's box, in fractions of its width and
 * height (0..1), so one layout serves every screen size.
 */
export interface TouchRegion {
  action: Action;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The first region containing the point (fractions of the box), or undefined. */
export function regionAt(regions: readonly TouchRegion[], fx: number, fy: number): Action | undefined {
  for (const r of regions) {
    if (fx >= r.x && fx < r.x + r.w && fy >= r.y && fy < r.y + r.h) return r.action;
  }
  return undefined;
}
