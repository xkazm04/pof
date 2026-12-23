// Resting loops: the story-walk dot moves by transform (no SVG geometry per frame), reduced motion parks it, and a
// looping drawing marked off-screen by runtime/restingLoops.ts pauses its animations.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RESTING_LOOP_SELECTOR, watchRestingLoops } from '@m/shelf/runtime/restingLoops';

// A Windows checkout may hold the stylesheet with CRLF line ends; the patterns below read plain newlines.
const css = readFileSync(new URL('../src/shelf/styles/genres.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('shelf resting loops (css)', () => {
  it('animates the walker with transform, never cx/cy', () => {
    const frames = /@keyframes walk\{([^@]*?)\}\n/.exec(css)?.[1] ?? '';
    expect(frames).toContain('transform:translate(');
    expect(frames).not.toMatch(/\bcx\b|\bcy\b/);
    expect(css).not.toMatch(/\.wk-walker\{cx/);
  });

  it('pauses every animation of an off-screen drawing', () => {
    expect(css).toContain(`${RESTING_LOOP_SELECTOR}[data-seen="0"] *{animation-play-state:paused}`);
  });
});

describe('a page without scripts', () => {
  const motion = readFileSync(new URL('../src/shelf/styles/motion.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  it('shows what a script would have revealed, and never lays the arrival veil over the page', () => {
    // These two start hidden and only a script shows them.
    expect(motion).toContain('[data-reveal]:not(.printed){opacity:0}');
    expect(motion).toMatch(/\.moves li\{[^}]*opacity:0\}/);
    const block = /@media\(scripting:none\)\{\n([\s\S]*?)\n\}/.exec(motion)?.[1] ?? '';
    expect(block).toMatch(/\[data-reveal\]:not\(\.printed\),\.moves li:not\(\.printed\)\{opacity:1\}/);
    expect(block).toMatch(/#arrival\{display:none\}/);
  });
});

describe('watchRestingLoops', () => {
  const el = () => ({ dataset: {} as Record<string, string> });
  it('marks drawings by visibility and clears the marks on stop', () => {
    const a = el();
    const b = el();
    let report: (e: { target: unknown; isIntersecting: boolean }[]) => void = () => {};
    const watched: unknown[] = [];
    let disconnected = false;
    const root = { querySelectorAll: (s: string) => (s === RESTING_LOOP_SELECTOR ? [a, b] : []) } as unknown as ParentNode;
    const stop = watchRestingLoops(root, (cb) => {
      report = cb as typeof report;
      return { observe: (t) => watched.push(t), disconnect: () => { disconnected = true; } };
    });
    expect(watched).toEqual([a, b]);
    report([{ target: a, isIntersecting: false }, { target: b, isIntersecting: true }]);
    expect(a.dataset.seen).toBe('0');
    expect(b.dataset.seen).toBe('1');
    stop();
    expect(disconnected).toBe(true);
    expect(a.dataset.seen).toBeUndefined();
  });

  it('does nothing without an observer or without drawings', () => {
    const root = { querySelectorAll: () => [] } as unknown as ParentNode;
    expect(() => watchRestingLoops(root, null)()).not.toThrow();
    let made = false;
    watchRestingLoops(root, () => { made = true; return { observe() {}, disconnect() {} }; })();
    expect(made).toBe(false);
  });
});
