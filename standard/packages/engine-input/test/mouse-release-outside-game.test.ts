// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { bindInput, createInputCore } from '@pof-std/engine-input';

it('releases the action when the player drags off the game and lets go', () => {
  const game = document.createElement('canvas');
  document.body.appendChild(game);
  const input = createInputCore({ clock: { frameOf: (ms) => Math.floor(ms * 60 / 1000) } });
  const unbind = bindInput(game, input, { tapAction: 'confirm' });

  try {
    document.body.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }));
    expect(input.drain()).toEqual([]);

    game.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    expect(input.drain()).toContainEqual(expect.objectContaining({ action: 'confirm', phase: 'down' }));

    document.body.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }));
    expect(input.drain()).toContainEqual(expect.objectContaining({ action: 'confirm', phase: 'up' }));
  } finally {
    unbind();
    game.remove();
  }
});
