/** Pointer gestures on the plan: what a press, a drag and two fingers do to the view. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { useGestures } from '@/components/floor/plan/useGestures';
import type { ViewApi } from '@/components/floor/plan/useView';

afterEach(cleanup);

function stage() {
  const calls = { drag: vi.fn(), grab: vi.fn(), drop: vi.fn(), wheelZoom: vi.fn(), panBy: vi.fn(), zoomBy: vi.fn() }, open = vi.fn();
  const api = { ...calls, view: () => ({ k: 1, tx: 0, ty: 0 }) } as unknown as ViewApi;
  function Stage() {
    const el = useRef<HTMLElement>(null), moving = useRef(false);
    useGestures(el, api, moving);
    return <main ref={el}><button type="button" onClick={open}>Weapons</button></main>;
  }
  const { container } = render(<Stage />);
  const el = container.querySelector('main') as HTMLElement;
  const send = (type: string, init: PointerEventInit) => { fireEvent(el, new window.PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: 'mouse', ...init })); };
  return { ...calls, open, send, button: container.querySelector('button') as HTMLElement };
}

describe('gestures on the plan', () => {
  it('a press let go outside the stage does not drag the plan when the pointer comes back', () => {
    const s = stage();
    s.send('pointerdown', { clientX: 4, clientY: 4, buttons: 1 });
    s.send('pointermove', { clientX: 300, clientY: 200, buttons: 0 });
    expect(s.drag).not.toHaveBeenCalled();
    s.send('pointerdown', { clientX: 4, clientY: 4, buttons: 1 });
    s.send('pointermove', { clientX: 60, clientY: 4, buttons: 1 });
    expect(s.drag).toHaveBeenCalledTimes(1);
  });

  it('after a touch drag, which sends no click, Enter on a room still opens it; a mouse drag\u2019s own click does not', () => {
    const s = stage(), drag = (pointerType: string) => {
      s.send('pointerdown', { pointerType, clientX: 10, clientY: 10, buttons: 1 });
      s.send('pointermove', { pointerType, clientX: 90, clientY: 10, buttons: 1 });
      s.send('pointerup', { pointerType, clientX: 90, clientY: 10 });
    };
    drag('mouse');
    fireEvent.click(s.button, { detail: 1 });
    expect(s.open).not.toHaveBeenCalled();
    drag('touch');
    fireEvent.click(s.button, { detail: 0 });
    expect(s.open).toHaveBeenCalledTimes(1);
  });

  it('two fingers zoom at the point between them, and the one that stays drags nothing', () => {
    const s = stage(), touch = (type: string, pointerId: number, clientX: number) => s.send(type, { pointerType: 'touch', pointerId, clientX, clientY: 100, buttons: 1 });
    touch('pointerdown', 1, 100); touch('pointerdown', 2, 200);
    touch('pointermove', 2, 300);
    expect(s.wheelZoom).toHaveBeenLastCalledWith(2, 200, 100);
    expect(s.panBy).toHaveBeenLastCalledWith(50, 0);
    touch('pointerup', 2, 300);
    touch('pointermove', 1, 400);
    expect(s.drag).not.toHaveBeenCalled();
    touch('pointerup', 1, 400);
    touch('pointerdown', 3, 100); touch('pointermove', 3, 160);
    expect(s.drag).toHaveBeenCalledTimes(1);
  });
});
