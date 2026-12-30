/** jsdom plays nothing: these say what an <audio> element would, in the order a browser says it. */
import { fireEvent } from '@testing-library/react';
import { vi } from 'vitest';

const running = new WeakSet<HTMLMediaElement>();

/** `play()` and `pause()` that keep `paused` and send their events. Undone by `vi.restoreAllMocks()`. */
export function fakePlayback(): void {
  const proto = window.HTMLMediaElement.prototype;
  vi.spyOn(proto, 'paused', 'get').mockImplementation(function (this: HTMLMediaElement) { return !running.has(this); });
  vi.spyOn(proto, 'play').mockImplementation(function (this: HTMLMediaElement) { running.add(this); fireEvent.play(this); return Promise.resolve(); });
  vi.spyOn(proto, 'pause').mockImplementation(function (this: HTMLMediaElement) { if (running.delete(this)) fireEvent.pause(this); });
}

/** What of the clip was played, in seconds. */
export function played(a: HTMLMediaElement, ranges: Array<[number, number]>, duration: number): void {
  Object.defineProperty(a, 'duration', { configurable: true, value: duration });
  Object.defineProperty(a, 'played', { configurable: true, value: { length: ranges.length, start: (i: number) => ranges[i][0], end: (i: number) => ranges[i][1] } });
}

/** Played from start to end: the last time update, then pause (already ended), then ended. */
export function playThrough(a: HTMLMediaElement, duration = 10): void {
  played(a, [[0, duration]], duration);
  fireEvent.timeUpdate(a);
  Object.defineProperty(a, 'ended', { configurable: true, value: true });
  running.delete(a);
  fireEvent.pause(a);
  fireEvent.ended(a);
  Object.defineProperty(a, 'ended', { configurable: true, value: false });
}
