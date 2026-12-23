/** Two fingers on the wheel: they zoom at the point between them, and they are neither a drag nor a tap. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { OrreryEngine } from '@/components/story/orrery/render/engine';
import { OrreryStage } from '@/components/story/orrery/OrreryStage';
import { screenToWorld } from '@/components/story/orrery/render/camera';
import { buildOrreryModel } from '@/lib/story/orrery';
import { installCanvasStub, stubElementBox } from '@/__tests__/components/story/orrery/_canvas';
import { honestyGraph } from '@/__tests__/components/story/orrery/panelFixture';

const made = vi.hoisted(() => ({ engine: null as unknown }));
vi.mock('@/components/story/orrery/render/engine', async (original) => {
  const real = await original<typeof import('@/components/story/orrery/render/engine')>();
  return { ...real, createOrreryEngine: (...a: Parameters<typeof real.createOrreryEngine>) => (made.engine = real.createOrreryEngine(...a)) };
});

function mount() {
  const model = buildOrreryModel(honestyGraph(), 'v');
  const onSelect = vi.fn();
  const { container } = render(
    <OrreryStage model={model} focus={model.root} selected={-1} lens={null} show={{ impact: true, paths: true, influence: true, flags: true }} onFocus={vi.fn()} onSelect={onSelect} onOpenDetail={vi.fn()} />,
  );
  act(() => { vi.advanceTimersByTime(100); });
  const wheel = container.querySelector('[data-role=orrery-canvas]') as HTMLElement;
  const finger = (kind: 'pointerDown' | 'pointerMove' | 'pointerUp', pointerId: number, clientX: number, clientY: number) =>
    act(() => { fireEvent[kind](wheel, { pointerType: 'touch', button: 0, pointerId, clientX, clientY }); });
  return { finger, onSelect, cam: () => (made.engine as OrreryEngine).camera() };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
  installCanvasStub();
  stubElementBox(390, 590);
  // jsdom only knows the mouse's pointer and refuses to capture a finger.
  vi.spyOn(Element.prototype, 'setPointerCapture').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('two fingers on the wheel', () => {
  it('zoom by how far they spread, and what was between them stays between them', () => {
    const { finger, cam } = mount();
    const before = cam();
    const held = screenToWorld(before, 150, 200);
    finger('pointerDown', 1, 130, 200);
    finger('pointerDown', 2, 170, 200);
    // Spread to three times the gap while the hand moves 30 px right and 40 down.
    finger('pointerMove', 1, 120, 240);
    finger('pointerMove', 2, 240, 240);
    const after = cam();
    expect(after.scale / before.scale).toBeCloseTo(3, 1);
    const now = screenToWorld(after, 180, 240);
    expect(now.x).toBeCloseTo(held.x, 3);
    expect(now.y).toBeCloseTo(held.y, 3);
  });

  it('are not a tap, and the finger that stays does not drag', () => {
    const { finger, cam, onSelect } = mount();
    // Two fingers rest on a sector and lift one after the other.
    finger('pointerDown', 1, 90, 400);
    finger('pointerDown', 2, 130, 400);
    finger('pointerUp', 2, 130, 400);
    const left = cam();
    finger('pointerMove', 1, 40, 300);
    expect(cam()).toEqual(left);
    finger('pointerUp', 1, 40, 300);
    expect(onSelect).not.toHaveBeenCalled();
    // The next single finger is an ordinary tap again.
    finger('pointerDown', 3, 90, 400);
    finger('pointerUp', 3, 90, 400);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
