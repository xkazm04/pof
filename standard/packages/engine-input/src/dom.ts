/**
 * The DOM binding: listens on one element (or window) and feeds the pure core.
 *
 * Touch and mouse are both listened to on purpose (not Pointer Events): a phone fires a touch and
 * then its compatibility mouse events, and the core's `synthetic` filter is what makes one tap
 * one press, which a test can prove. Every press carries `event.timeStamp`, never the time it
 * was polled.
 */
import { DEFAULT_KEYS, DEFAULT_PAD_BUTTONS, regionAt, type Action, type TouchRegion } from './actions.ts';
import type { FeedResult, InputCore } from './core.ts';

export interface BindInputOptions {
  /** `KeyboardEvent.code` -> action. Default `DEFAULT_KEYS`. */
  keys?: Readonly<Record<string, Action>>;
  /** Emit a key release only when the last key bound to its action is released. */
  coalesceKeyReleases?: boolean;
  /** On-screen buttons; a tap inside one fires its action. */
  regions?: readonly TouchRegion[];
  /** What a tap or click outside every region fires. Default `press` (tap anywhere = the timing button). */
  tapAction?: Action;
  /** Call `preventDefault` on bound keys and touches (stops scroll/zoom). Default true. */
  preventDefault?: boolean;
  /** Observe every feed (tests, a debug overlay). */
  onFeed?: (result: FeedResult) => void;
}

/** Fields that take typing: their keys are the player's text, not the game's. */
const TYPING =
  'input:not([type=button], [type=submit], [type=reset], [type=image], [type=checkbox], [type=radio]), textarea, select, [contenteditable]:not([contenteditable=false])';

const isTyping = (e: Event): boolean => {
  const at = e.composedPath()[0] ?? e.target;
  return typeof Element !== 'undefined' && at instanceof Element && at.closest(TYPING) !== null;
};

/**
 * Bind and return the unbind function. A key pressed with Ctrl, Alt or Meta held is the browser's shortcut and a
 * key typed in a text field is text; both are left alone. A game that binds Ctrl, Alt or Meta itself keeps them.
 */
export function bindInput(target: HTMLElement | Window, core: InputCore, options: BindInputOptions = {}): () => void {
  const keys = options.keys ?? DEFAULT_KEYS;
  const regions = options.regions ?? [];
  const tapAction = options.tapAction ?? 'press';
  const prevent = options.preventDefault ?? true;
  const onFeed = options.onFeed;

  const box = (): { left: number; top: number; width: number; height: number } => {
    if ('getBoundingClientRect' in target) {
      const r = target.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
    return { left: 0, top: 0, width: target.innerWidth, height: target.innerHeight };
  };
  const actionAt = (clientX: number, clientY: number): Action => {
    const b = box();
    if (b.width <= 0 || b.height <= 0) return tapAction;
    return regionAt(regions, (clientX - b.left) / b.width, (clientY - b.top) / b.height) ?? tapAction;
  };
  // A touch's action is decided at touchstart and reused at touchend, so a finger that slides off
  // a button still releases the action it pressed.
  const touchActions = new Map<number, Action>();
  let mouseAction: Action | undefined;

  const feed = (r: Parameters<InputCore['feed']>[0]): void => {
    const result = core.feed(r);
    onFeed?.(result);
  };

  const binds = (modifier: string): boolean => keys[`${modifier}Left`] !== undefined || keys[`${modifier}Right`] !== undefined;
  const own = { ctrl: binds('Control'), alt: binds('Alt'), meta: binds('Meta') };
  const isShortcut = (k: KeyboardEvent): boolean => (k.ctrlKey && !own.ctrl) || (k.altKey && !own.alt) || (k.metaKey && !own.meta);
  // Keys whose down was fed: only those are released, whatever is held or focused by then.
  const heldKeys = new Set<string>();

  const onKey = (phase: 'down' | 'up') => (e: Event): void => {
    const k = e as KeyboardEvent;
    const action = keys[k.code];
    if (action === undefined) return;
    if (phase === 'up') {
      if (!heldKeys.delete(k.code)) return;
      if (options.coalesceKeyReleases && [...heldKeys].some((code) => keys[code] === action)) {
        if (prevent) k.preventDefault();
        return;
      }
    } else {
      if (isShortcut(k) || isTyping(k)) return;
      heldKeys.add(k.code);
    }
    if (prevent) k.preventDefault();
    feed({ action, source: 'key', phase, timeStamp: k.timeStamp, repeat: k.repeat });
  };
  const onTouchStart = (e: Event): void => {
    const t = e as TouchEvent;
    if (prevent && t.cancelable) t.preventDefault();
    for (const touch of Array.from(t.changedTouches)) {
      const action = actionAt(touch.clientX, touch.clientY);
      touchActions.set(touch.identifier, action);
      feed({ action, source: 'touch', phase: 'down', timeStamp: t.timeStamp });
    }
  };
  const onTouchEnd = (e: Event): void => {
    const t = e as TouchEvent;
    for (const touch of Array.from(t.changedTouches)) {
      const action = touchActions.get(touch.identifier) ?? actionAt(touch.clientX, touch.clientY);
      touchActions.delete(touch.identifier);
      feed({ action, source: 'touch', phase: 'up', timeStamp: t.timeStamp });
    }
  };
  const onMouseDown = (e: Event): void => {
    const m = e as MouseEvent;
    if (m.button !== 0) return;
    mouseAction = actionAt(m.clientX, m.clientY);
    feed({ action: mouseAction, source: 'mouse', phase: 'down', timeStamp: m.timeStamp });
  };
  const onMouseUp = (e: Event): void => {
    const m = e as MouseEvent;
    if (m.button !== 0 || mouseAction === undefined) return;
    const action = mouseAction;
    mouseAction = undefined;
    feed({ action, source: 'mouse', phase: 'up', timeStamp: m.timeStamp });
  };

  // Keys are read at the window of the target's document so focus inside the game still reaches them.
  const keyTarget: EventTarget = 'ownerDocument' in target && target.ownerDocument?.defaultView ? target.ownerDocument.defaultView : target;
  const listeners: [EventTarget, string, (e: Event) => void, AddEventListenerOptions][] = [
    [keyTarget, 'keydown', onKey('down'), {}],
    [keyTarget, 'keyup', onKey('up'), {}],
    [target, 'touchstart', onTouchStart, { passive: !prevent }],
    [target, 'touchend', onTouchEnd, {}],
    [target, 'touchcancel', onTouchEnd, {}],
    [target, 'mousedown', onMouseDown, {}],
    [target, 'mouseup', onMouseUp, {}],
  ];
  // Capture releases elsewhere in the window, even if another element stops bubbling.
  if (keyTarget !== target) listeners.push([keyTarget, 'mouseup', onMouseUp, { capture: true }]);
  for (const [t, type, fn, opts] of listeners) t.addEventListener(type, fn, opts);
  return () => {
    for (const [t, type, fn, opts] of listeners) t.removeEventListener(type, fn, opts);
  };
}

/** The slice of the Gamepad API the poller reads, so a test can pass a fake. */
export interface PadLike {
  index: number;
  connected: boolean;
  /** `performance.now()`-timebase time the pad's state last changed. */
  timestamp: number;
  buttons: readonly { pressed: boolean }[];
}

export interface GamepadPoller {
  /** Read every pad once and feed each button edge. Call from the host's frame callback. */
  poll(): void;
}

/**
 * The Gamepad API has no events for buttons, so a pad is polled. The press time is the pad's own
 * `timestamp` (when its state changed), the closest thing to `event.timeStamp` it offers.
 */
export function createGamepadPoller(
  core: InputCore,
  getGamepads: () => readonly (PadLike | null)[],
  buttons: Readonly<Record<number, Action>> = DEFAULT_PAD_BUTTONS,
): GamepadPoller {
  const was = new Map<number, boolean[]>();
  return {
    poll() {
      for (const pad of getGamepads()) {
        if (pad === null || !pad.connected) continue;
        const prev = was.get(pad.index) ?? [];
        const now = pad.buttons.map((b) => b.pressed);
        now.forEach((pressed, i) => {
          const action = buttons[i];
          if (action === undefined || pressed === (prev[i] ?? false)) return;
          core.feed({ action, source: 'pad', phase: pressed ? 'down' : 'up', timeStamp: pad.timestamp });
        });
        was.set(pad.index, now);
      }
    },
  };
}
