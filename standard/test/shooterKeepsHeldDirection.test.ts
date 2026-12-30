// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';

test('releasing D leaves the right arrow steering the shooter', async () => {
  const html = readFileSync(join(import.meta.dirname, '../starters/shooter/index.html'), 'utf8');
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  vi.stubGlobal('matchMedia', () => ({ matches: false }));

  try {
    const { Controls } = await import('../starters/shooter/controls');
    const { Arena } = await import('../starters/shooter/arena');
    const { readTheme } = await import('../starters/shooter/theme');
    const arena = new Arena(readTheme(), 1280, 720, () => 0.5);
    const noop = () => {};
    const controls = new Controls(() => arena, {
      begin() { arena.started = true; },
      pause: noop, resume: noop, retry: noop, sound: noop, unlock: noop, choose: noop,
    });
    const key = (type: 'keydown' | 'keyup', code: string, time: number) => {
      const event = new KeyboardEvent(type, { code, bubbles: true });
      Object.defineProperty(event, 'timeStamp', { value: time });
      document.getElementById('world')!.dispatchEvent(event);
    };

    key('keydown', 'ArrowRight', 100);
    arena.step(controls.read(arena, false));
    key('keydown', 'KeyD', 200);
    arena.step(controls.read(arena, false));
    const beforeRelease = arena.hero.x;

    key('keyup', 'KeyD', 300);
    arena.step(controls.read(arena, false));

    expect(arena.hero.x).toBeGreaterThan(beforeRelease);

    key('keyup', 'ArrowRight', 400);
    expect(controls.read(arena, false).x).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});
