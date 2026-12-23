/** The video player: what its buttons do, two on one clock, one sound at a time, and words when it cannot play. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import VideoPlayer, { type VideoPeers } from '@/components/floor/media/VideoPlayer';

const paused = new WeakMap<HTMLMediaElement, boolean>();
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(function (this: HTMLMediaElement) { return paused.get(this) ?? true; });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) { paused.set(this, false); fireEvent.play(this); return Promise.resolve(); });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) { if (paused.get(this) === false) { paused.set(this, true); fireEvent.pause(this); } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const video = (i = 0) => document.querySelectorAll('video')[i];
const button = (name: string | RegExp, i = 0) => screen.getAllByRole('button', { name })[i];
/** The browser has read the head of the file. */
const known = (v: HTMLVideoElement, seconds = 8) => {
  Object.defineProperties(v, { duration: { value: seconds, configurable: true }, videoWidth: { value: 960, configurable: true }, videoHeight: { value: 540, configurable: true } });
  fireEvent.loadedMetadata(v);
};

describe('one video', () => {
  it('shows its still, tells its size once known, and downloads nothing more before it is played', () => {
    const onMeasured = vi.fn();
    render(<VideoPlayer src="/turn.mp4" poster="/turn.webp" label="Turntable" onMeasured={onMeasured} />);
    expect(video().getAttribute('poster')).toBe('/turn.webp');
    expect(video().getAttribute('preload')).toBe('metadata');
    expect(video().autoplay).toBe(false);
    expect((screen.getByRole('slider', { name: 'Time' }) as HTMLInputElement).disabled).toBe(true);
    known(video());
    expect(onMeasured).toHaveBeenCalledWith({ w: 960, h: 540, seconds: 8 });
    expect(screen.getByRole('slider', { name: 'Time' }).getAttribute('aria-valuetext')).toBe('0.0 s of 8.0 s');
  });

  it('plays, pauses, steps a frame, goes to a time and changes its speed by buttons', () => {
    render(<VideoPlayer src="/turn.mp4" label="Turntable" />);
    known(video());
    fireEvent.click(button('Play'));
    expect(video().paused).toBe(false);
    fireEvent.change(screen.getByRole('slider', { name: 'Time' }), { target: { value: '4' } });
    expect(video().currentTime).toBe(4);
    fireEvent.click(button('One frame on'));
    expect(video().paused).toBe(true);
    expect(video().currentTime).toBeCloseTo(4 + 1 / 30, 3);
    fireEvent.click(button('One frame back'));
    expect(video().currentTime).toBeCloseTo(4, 3);
    fireEvent.click(button(/^Speed 1/));
    expect(video().playbackRate).toBe(2);
    fireEvent.rateChange(video());
    fireEvent.click(button(/^Speed 2/));
    expect(video().playbackRate).toBe(0.25);
  });

  it('says so when the browser cannot play it', () => {
    render(<VideoPlayer src="/broken.mp4" label="Broken" />);
    fireEvent.error(video());
    expect(screen.getByRole('alert').textContent).toContain('cannot play this video');
    expect((button('Play') as HTMLButtonElement).disabled).toBe(true);
  });

  it('stops when its page goes', () => {
    const { unmount } = render(<VideoPlayer src="/turn.mp4" label="Turntable" />), v = video();
    known(v);
    fireEvent.click(button('Play'));
    unmount();
    expect(v.paused).toBe(true);
  });
});

describe('two videos side by side', () => {
  const pair = () => {
    const peers: VideoPeers = new Set();
    render(<><VideoPlayer src="/a.mp4" label="A" peers={peers} /><VideoPlayer src="/b.mp4" label="B" peers={peers} quiet /></>);
    known(video(0)); known(video(1), 5);
  };
  it('do what either one is told, and only the first is heard', () => {
    pair();
    fireEvent.click(button('Play', 1));
    expect([video(0).paused, video(1).paused]).toEqual([false, false]);
    expect([video(0).muted, video(1).muted]).toEqual([false, true]);
    fireEvent.change(screen.getAllByRole('slider', { name: 'Time' })[0], { target: { value: '7' } });
    expect([video(0).currentTime, video(1).currentTime]).toEqual([7, 5]);
  });
  it('are brought back together when one falls behind, but not for a moment nobody sees', () => {
    pair();
    fireEvent.click(button('Play'));
    act(() => { video(0).currentTime = 2; video(1).currentTime = 1.95; fireEvent.timeUpdate(video(0)); });
    expect(video(1).currentTime).toBe(1.95);
    act(() => { video(1).currentTime = 1.5; fireEvent.timeUpdate(video(0)); });
    expect(video(1).currentTime).toBe(2);
    act(() => { video(1).currentTime = 0.5; fireEvent.timeUpdate(video(1)); });
    expect(video(0).currentTime).toBe(2);
  });
});
