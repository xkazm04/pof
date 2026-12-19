import { bindInput, createInputCore, DEFAULT_KEYS, type Action } from '@pof-std/engine-input';
import { msToFrame } from '@pof-std/engine-core';
import type { Command, Match } from './match.ts';
import type { Stage } from './stage.ts';

const keys: Record<string, Action> = {
  ...DEFAULT_KEYS, KeyZ: 'cancel', KeyE: 'confirm', KeyH: 'pause', KeyR: 'pause',
  Digit1: 'confirm', Digit2: 'confirm', Digit3: 'confirm', Digit4: 'confirm',
};

export function controls(s: Stage, game: Match) {
  const input = createInputCore({ clock: { frameOf: msToFrame }, bufferMs: 100, debounceMs: 15 });
  const field = document.querySelector('canvas')!;
  // engine-input owns event filtering. Keep the specific tile/button and the
  // extra shortcuts alongside its named actions, captured on the same event.
  let code = '';
  let hit: Command = -1;
  let tab = false;
  let pressed = -1;
  let single = false;
  function location(x: number, y: number, el: EventTarget | null) {
    const button = el instanceof Element ? el.closest('button') : null;
    const cmd = button?.dataset.command;
    hit = button?.disabled ? -1 : cmd ? cmd as Command : s.view.tile(x, y);
    game.point(typeof hit === 'number' ? hit : -1);
  }
  window.addEventListener('keydown', e => {
    pressed = -1;
    code = e.code;
    if (code === 'Tab') {
      tab = true;
      game.keyboard = false;
    }
  }, true);
  window.addEventListener('mousedown', e => location(e.clientX, e.clientY, e.target), true);
  window.addEventListener('touchstart', e => {
    single = e.touches.length === 1;
    if (!single) {
      pressed = -1;
      game.point(-1);
      return;
    }
    const t = e.changedTouches[0];
    location(t.clientX, t.clientY, e.target);
  }, { capture: true, passive: true });
  // Keep the accepted touch down as a preview. Releasing on another tile,
  // adding a second finger or losing the contact cancels the order.
  function preview(e: TouchEvent) {
    if (pressed < 0) return;
    const t = e.changedTouches[0];
    game.point(s.view.tile(t.clientX, t.clientY) === pressed ? pressed : -1);
  }
  window.addEventListener('touchmove', preview, { passive: true });
  window.addEventListener('touchend', preview, true);
  window.addEventListener('touchcancel', () => {
    pressed = -1;
    game.point(-1);
  }, true);
  window.addEventListener('mousemove', e => {
    if (game.dialog) { game.keyboard = false; return; }
    if (game.mode !== 'orders') return;
    location(e.clientX, e.clientY, e.target);
    const at = typeof hit === 'number' ? hit : -1;
    document.body.style.cursor = game.moves.has(at) || game.b.units.some(u => u.hp && u.at === at) ? 'pointer' : '';
  });
  const vectors: Record<string, [number, number]> = {
    menuUp: [0, -1], menuLeft: [-1, 0], menuDown: [0, 1], menuRight: [1, 0],
  };
  bindInput(window, input, { keys, onFeed(result) {
    if (!result.kept) return;
    input.drain();
    const r = result.record;
    if (r.source === 'touch') {
      if (!single) return;
      if (r.phase === 'up') {
        if (pressed >= 0 && game.cursor === pressed && game.available) game.command(pressed);
        pressed = -1;
        return;
      }
      if (typeof hit === 'number') {
        tab = false;
        pressed = game.available ? hit : -1;
        return;
      }
    }
    if (r.phase !== 'down') return;
    if (r.source !== 'key') {
      tab = false;
      game.keyboard = false;
      game.command(hit);
      return;
    }
    const focused = document.activeElement;
    if (tab && focused instanceof HTMLButtonElement && (code === 'Enter' || code === 'Space')) {
      game.command(focused.dataset.command as Command);
      return;
    }
    tab = false;
    if (focused instanceof HTMLButtonElement) focused.blur();
    if (vectors[r.action]) {
      const [dx, dy] = vectors[r.action];
      if (s.view.rotated && !game.dialog) game.navigate(-dy, dx);
      else game.navigate(dx, dy);
      return;
    }
    game.keyboard = true;
    if (code.startsWith('Digit')) game.command(`unit${Number(code[5]) - 1}`);
    else if (code === 'KeyE') game.command('end');
    else if (code === 'KeyR') game.command('restart');
    else if (r.action === 'pause') game.command(game.menu ? 'back' : 'help');
    else if (r.action === 'press') {
      if (game.dialog) game.confirm();
      else game.command('next');
    }
    else if (r.action === 'cancel') game.command(game.menu ? 'back' : 'undo');
    else game.confirm();
  } });
  // The engine prevents compatibility mouse events, so a tap will not focus
  // the frame on its own. Wait for user activation on release, after the
  // engine has delivered the order, before focusing for future blur events.
  window.addEventListener('touchend', () => {
    if (!document.hasFocus() && navigator.userActivation.isActive) {
      const active = field.inert ? document.querySelector('article')! : field;
      active.focus({ preventScroll: true });
    }
  });
  return () => {
    if (pressed >= 0) game.point(-1);
    pressed = -1;
    single = false;
    input.reset();
  };
}
