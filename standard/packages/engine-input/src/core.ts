/**
 * The pure input core: raw presses in, action records out. No DOM, no clock.
 *
 * Every record carries the press's OWN time (`timeStamp`, the DOM event's `event.timeStamp`, a
 * `performance.now()`-based value) and the sim frame of that time, computed by the game's clock
 * seam. A press that is polled two frames late is still graded at the frame it happened in.
 *
 * Three filters run before a press is kept:
 *  - `repeat`: an OS key auto-repeat is never a press;
 *  - `synthetic`: a mouse event within `syntheticMouseMs` after a touch is the browser's
 *    compatibility echo of that touch, so a tap counts once;
 *  - `debounce`: a second down of the same action within `debounceMs` is contact bounce.
 *
 * Kept downs also enter a short history that `take` / `takeFrames` read, so a press up to
 * `bufferMs` (or `bufferFrames`) BEFORE a timing window opens is kept for that window.
 */
import type { Action, InputSource } from './actions.ts';

/** The game's fixed-step mapping from an event time (ms, `performance.now()` timebase) to a sim frame. */
export interface InputClock {
  frameOf(timeStampMs: number): number;
}

export interface RawPress {
  action: Action;
  source: InputSource;
  phase: 'down' | 'up';
  /** The DOM event's own `timeStamp` (ms, `performance.now()` timebase). */
  timeStamp: number;
  /** True for an OS key auto-repeat. Omitted means false. */
  repeat?: boolean;
}

export interface ActionRecord {
  action: Action;
  source: InputSource;
  phase: 'down' | 'up';
  timeStamp: number;
  /** `clock.frameOf(timeStamp)`. */
  frame: number;
}

export type FeedResult =
  | { kept: true; record: ActionRecord }
  | { kept: false; reason: 'repeat' | 'synthetic' | 'debounce' };

export interface InputCoreOptions {
  clock: InputClock;
  /** How long before a window opens a press is still kept for it. Default 150 ms. */
  bufferMs?: number;
  /** The same buffer in frames, for `takeFrames`. Default: `bufferMs` at 60 Hz, rounded. */
  bufferFrames?: number;
  /** A second down of the same action within this is dropped. Default 30 ms. */
  debounceMs?: number;
  /** Mouse events within this after a touch event are the touch's echo. Default 800 ms. */
  syntheticMouseMs?: number;
  /** Most downs kept in the history. Default 64. */
  historySize?: number;
}

export interface TakenPress {
  record: ActionRecord;
  /** True when the press came before the window opened (kept by the buffer). */
  early: boolean;
}

export interface InputCore {
  /** Filter one raw press; a kept one is queued for `drain` and (if a down) recorded for `take`. */
  feed(raw: RawPress): FeedResult;
  /** Every kept record since the last drain, in arrival order. */
  drain(): ActionRecord[];
  /**
   * The first unconsumed down of `action` in `[openMs - bufferMs, closeMs]`; marks it consumed.
   * Undefined when there is none.
   */
  take(action: Action, window: { openMs: number; closeMs: number }): TakenPress | undefined;
  /** Same as `take`, in sim frames: `[openFrame - bufferFrames, closeFrame]`. */
  takeFrames(action: Action, window: { openFrame: number; closeFrame: number }): TakenPress | undefined;
  /** Drop history entries older than `timeStampMs` (call once per step with a time well behind now). */
  forget(beforeMs: number): void;
  /** Clear the queue and the history (scene change, pause). */
  reset(): void;
}

interface HistoryEntry {
  record: ActionRecord;
  consumed: boolean;
}

export function createInputCore(options: InputCoreOptions): InputCore {
  const clock = options.clock;
  const bufferMs = options.bufferMs ?? 150;
  const bufferFrames = options.bufferFrames ?? Math.round((bufferMs * 60) / 1000);
  const debounceMs = options.debounceMs ?? 30;
  const syntheticMouseMs = options.syntheticMouseMs ?? 800;
  const historySize = options.historySize ?? 64;

  let queue: ActionRecord[] = [];
  let history: HistoryEntry[] = [];
  let lastTouchAt = Number.NEGATIVE_INFINITY;
  const lastDownAt = new Map<Action, number>();

  function pick(match: (r: ActionRecord) => boolean, action: Action, isEarly: (r: ActionRecord) => boolean): TakenPress | undefined {
    for (const entry of history) {
      if (entry.consumed || entry.record.action !== action) continue;
      if (!match(entry.record)) continue;
      entry.consumed = true;
      return { record: entry.record, early: isEarly(entry.record) };
    }
    return undefined;
  }

  return {
    feed(raw) {
      if (raw.repeat === true) return { kept: false, reason: 'repeat' };
      if (raw.source === 'touch') lastTouchAt = Math.max(lastTouchAt, raw.timeStamp);
      if (raw.source === 'mouse' && raw.timeStamp - lastTouchAt >= 0 && raw.timeStamp - lastTouchAt < syntheticMouseMs) {
        return { kept: false, reason: 'synthetic' };
      }
      if (raw.phase === 'down') {
        const prev = lastDownAt.get(raw.action);
        if (prev !== undefined && raw.timeStamp - prev >= 0 && raw.timeStamp - prev < debounceMs) {
          return { kept: false, reason: 'debounce' };
        }
        lastDownAt.set(raw.action, raw.timeStamp);
      }
      const record: ActionRecord = {
        action: raw.action,
        source: raw.source,
        phase: raw.phase,
        timeStamp: raw.timeStamp,
        frame: clock.frameOf(raw.timeStamp),
      };
      queue.push(record);
      if (record.phase === 'down') {
        history.push({ record, consumed: false });
        if (history.length > historySize) history = history.slice(history.length - historySize);
      }
      return { kept: true, record };
    },
    drain() {
      const out = queue;
      queue = [];
      return out;
    },
    take(action, w) {
      return pick(
        (r) => r.timeStamp >= w.openMs - bufferMs && r.timeStamp <= w.closeMs,
        action,
        (r) => r.timeStamp < w.openMs,
      );
    },
    takeFrames(action, w) {
      return pick(
        (r) => r.frame >= w.openFrame - bufferFrames && r.frame <= w.closeFrame,
        action,
        (r) => r.frame < w.openFrame,
      );
    },
    forget(beforeMs) {
      history = history.filter((e) => e.record.timeStamp >= beforeMs);
    },
    reset() {
      queue = [];
      history = [];
      lastDownAt.clear();
      // `lastTouchAt` stays: the browser sends a tap's mouse events after the touch, so a tap that changed the
      // scene (and reset the input) would otherwise count again in the new one.
    },
  };
}
