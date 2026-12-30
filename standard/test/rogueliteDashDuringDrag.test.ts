// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';

test('right-click dashes while the left button is dragging in the shrine', async () => {
  const html = readFileSync(join(import.meta.dirname, '../starters/roguelite/index.html'), 'utf8');
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  vi.stubGlobal('matchMedia', () => ({ matches: false }));

  try {
    const { Controls } = await import('../starters/roguelite/controls');
    const { Hud } = await import('../starters/roguelite/hud');
    const { Run } = await import('../starters/roguelite/run');
    const canvas = document.querySelector('canvas')!;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1280, 720));
    canvas.setPointerCapture = () => {};

    const ui = new Hud();
    const run = new Run(() => 0.5);
    const noop = () => {};
    const controls = new Controls(ui, noop, noop, noop, noop);
    const tick = (now: number) => {
      controls.read(run, ui, false, noop, noop, noop);
      run.tick(controls.movement(run, now));
    };
    const mouse = (type: string, button: number, buttons: number, timeStamp: number) => {
      const event = new MouseEvent(type, {
        button, buttons, clientX: 800, clientY: 390, bubbles: true, cancelable: true,
      });
      Object.defineProperties(event, {
        pointerId: { value: 1 },
        pointerType: { value: 'mouse' },
        timeStamp: { value: timeStamp },
      });
      canvas.dispatchEvent(event);
    };

    mouse('pointerdown', 0, 1, 100);
    mouse('mousedown', 0, 1, 100);
    const beforeDrag = run.p.x;
    tick(116);
    expect(run.p.x).toBeGreaterThan(beforeDrag);
    const beforeRightClick = run.p.dashCount;

    // With a mouse button already held, pressing another emits mousedown
    // and pointermove, with no second pointerdown.
    mouse('pointermove', 2, 3, 130);
    mouse('mousedown', 2, 3, 130);
    tick(133);

    expect(run.p.dashCount).toBe(beforeRightClick + 1);
  } finally {
    vi.unstubAllGlobals();
  }
});
