import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createRef } from 'react';
import AudioPlayer, { type AudioHandle } from '@/components/floor/media/AudioPlayer';
import ClipPlayer, { type ClipHandle } from '@/components/floor/media/ClipPlayer';
import { clock, frameAt, frameStart, two, soundTime } from '@/components/floor/media/format';

afterEach(cleanup);

let reduced = false;
beforeEach(() => {
  reduced = false;
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') ? reduced : false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe('media formats', () => {
  it('pads, clocks and maps time to frames', () => {
    expect(two(3)).toBe('03');
    expect(clock(83.4)).toBe('1:23');
    expect(clock(undefined)).toBe('');
    expect(frameAt(0, [80, 130, 160])).toBe(0);
    expect(frameAt(100, [80, 130, 160])).toBe(1);
    expect(frameAt(380, [80, 130, 160])).toBe(0);
    expect(frameStart(2, [80, 130, 160])).toBe(210);
  });
});

describe('AudioPlayer', () => {
  it('draws the waveform from ingest peaks, the tag in words, the transcript, and fetches nothing before play', () => {
    const onInfo = vi.fn();
    const { container } = render(<AudioPlayer src="/a.ogg" label="Line" tag="TEMP · In-game line" transcript="Okay." peaks={[10, 50, 100]} durationS={23.9} onInfo={onInfo} />);
    expect(container.querySelector('audio')?.getAttribute('preload')).toBe('none');
    expect(container.textContent).toContain('TEMP · In-game line');
    expect(container.textContent).toContain('\u201COkay.\u201D');
    expect(container.textContent).toContain('0:23');
    const bars = container.querySelectorAll('[aria-hidden="true"] i');
    expect(bars.length).toBe(3);
    expect((bars[0] as HTMLElement).style.height).toBe('10%');
    const info = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Take info');
    fireEvent.click(info as HTMLElement);
    expect(onInfo).toHaveBeenCalledTimes(1);
  });

  it('a sound under ten seconds shows tenths: a short shot is never 0:00 long', () => {
    const { container } = render(<AudioPlayer src="/a.ogg" label="Shot" durationS={0.82} />);
    expect(container.textContent).toContain('0.0 s');
    expect(container.textContent).toContain('0.8 s');
    expect(container.textContent).not.toContain('0:00');
    expect(soundTime(23.9, 23.9)).toBe('0:23');
    expect(soundTime(1, undefined)).toBe('0:01');
  });

  it('plays by itself only when asked to at mount; the handle plays and pauses', () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const ref = createRef<AudioHandle>();
    const { rerender } = render(<AudioPlayer key="a" ref={ref} src="/a.ogg" label="A" size="large" />);
    rerender(<AudioPlayer key="a" ref={ref} src="/a.ogg" label="A" size="large" autoPlay />);
    expect(play).toHaveBeenCalledTimes(0);
    rerender(<AudioPlayer key="b" ref={ref} src="/b.ogg" label="B" size="large" autoPlay />);
    expect(play).toHaveBeenCalledTimes(1);
    act(() => ref.current?.toggle());
    expect(play).toHaveBeenCalledTimes(2);
    play.mockRestore();
  });

  it('without peaks draws a flat track, never an invented waveform', () => {
    const { container } = render(<AudioPlayer src="/a.ogg" label="Line" />);
    expect(container.querySelectorAll('i').length).toBe(0);
    expect(container.textContent).toContain('Line');
  });
});

describe('ClipPlayer', () => {
  const strip = { src: '/strip.webp', count: 3 };

  it('steps frames of a strip with NN / NN and freezes on a frame through its handle', () => {
    const ref = createRef<ClipHandle>();
    const { container } = render(<ClipPlayer ref={ref} src="/c.gif" kind="gif" label="Strike" strip={strip} frameMs={[80, 130, 160]} autoPlay={false} />);
    const read = () => [...container.querySelectorAll('span')].map((s) => s.textContent).find((t) => /\d\d \/ \d\d/.test(t ?? ''));
    expect(read()).toBe('01 / 03');
    fireEvent.click(container.querySelector('[aria-label="Next frame"]') as HTMLElement);
    expect(read()).toBe('02 / 03');
    fireEvent.click(container.querySelector('[aria-label="Previous frame"]') as HTMLElement);
    fireEvent.click(container.querySelector('[aria-label="Previous frame"]') as HTMLElement);
    expect(read()).toBe('03 / 03');
    act(() => ref.current?.show(1));
    expect(read()).toBe('02 / 03');
    expect(container.querySelector('[role="img"]')?.getAttribute('data-frame')).toBe('1');
  });

  it('follows a sync group: shows the frame at t and reports a step', () => {
    const onSeek = vi.fn();
    const { container } = render(<ClipPlayer src="/c.gif" kind="gif" label="Strike" strip={strip} frameMs={[80, 130, 160]} syncGroup={{ t: 0.1, playing: false, onSeek }} />);
    expect(container.querySelector('[role="img"]')?.getAttribute('data-frame')).toBe('1');
    fireEvent.click(container.querySelector('[aria-label="Next frame"]') as HTMLElement);
    expect(onSeek).toHaveBeenLastCalledWith(0.21);
  });

  it('plays a bare GIF natively and says it has no frames to step; reduced motion starts nothing', () => {
    reduced = true;
    const { container } = render(<ClipPlayer src="/c.gif" kind="gif" label="Walk" />);
    expect(container.textContent).toContain('no frames to step');
    expect(container.querySelector('img')).toBeNull();
    fireEvent.click(container.querySelector('[aria-label="Play animation"]') as HTMLElement);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/c.gif');
  });

  it('loads no video before play and keeps the provenance label', () => {
    const { container } = render(<ClipPlayer src="/c.mp4" kind="video" label="Round" provenance="Game file" autoPlay={false} />);
    expect(container.querySelector('video')?.getAttribute('preload')).toBe('none');
    expect(container.textContent).toContain('Game file');
  });
});

describe('players the page drives', () => {
  it("a clip's own play button starts and stops its group", () => {
    const onPlay = vi.fn();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const { getByRole, rerender } = render(<ClipPlayer src="/a.webm" kind="video" label="A" syncGroup={{ t: 0, playing: false, onSeek: vi.fn(), onPlay }} />);
    fireEvent.click(getByRole('button', { name: 'Play animation' }));
    expect(onPlay).toHaveBeenLastCalledWith(true);
    rerender(<ClipPlayer src="/a.webm" kind="video" label="A" syncGroup={{ t: 0, playing: true, onSeek: vi.fn(), onPlay }} />);
    fireEvent.click(getByRole('button', { name: 'Pause animation' }));
    expect(onPlay).toHaveBeenLastCalledWith(false);
  });

  it('a recording plays at the speed it is given, also after its file is loaded', () => {
    const { container, rerender } = render(<AudioPlayer src="/a.ogg" label="Line" rate={1.5} />);
    const a = container.querySelector('audio') as HTMLAudioElement;
    expect([a.playbackRate, a.defaultPlaybackRate]).toEqual([1.5, 1.5]);
    rerender(<AudioPlayer src="/a.ogg" label="Line" />);
    expect(a.playbackRate).toBe(1);
  });
});
