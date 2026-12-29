import { expect, it } from 'vitest';
import { tooltipPosition } from '@/components/ui/tooltipPosition';

it('keeps a wrapped note readable when neither side of its trigger has room', () => {
  // A Voice queue row with a multiline note in a short landscape window.
  const viewport = { width: 640, height: 250 };
  const row = { left: 36, top: 100, width: 380, height: 42 };
  const note = { width: 256, height: 132 };

  const position = tooltipPosition(row, note, viewport, 'top');

  expect(position.top).toBeGreaterThanOrEqual(0);
  expect(position.top + note.height).toBeLessThanOrEqual(viewport.height);
});

it('keeps a bubble inside the viewport when less than eight pixels remain', () => {
  const viewport = { width: 260, height: 250 };
  const trigger = { left: 220, top: 100, width: 32, height: 20 };
  const bubble = { width: 255, height: 40 };

  const position = tooltipPosition(trigger, bubble, viewport, 'top');

  expect(position.left).toBeGreaterThanOrEqual(0);
  expect(position.left + bubble.width).toBeLessThanOrEqual(viewport.width);
});
