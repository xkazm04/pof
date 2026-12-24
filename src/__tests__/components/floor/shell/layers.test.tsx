/** A layer's code loads apart: a skeleton until it is there, at once when it already is, and a way out when it can not come. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentType } from 'react';
import { cleanup, render, screen } from '@testing-library/react';

const state = vi.hoisted(() => ({ fail: false, asked: 0 }));
vi.mock('@/components/floor/hall/HallApp', () => ({
  get default() {
    state.asked++;
    if (state.fail) throw new Error('chunk is gone');
    return () => <p>the Hall itself</p>;
  },
}));
/** The layer without what the shell gives it: only its loading is looked at. */
const layers = async () => {
  const m = await import('@/components/floor/shell/layers');
  return { ...m, Hall: m.HallSurface as unknown as ComponentType };
};

describe('a layer that loads apart', () => {
  beforeEach(() => { cleanup(); vi.resetModules(); state.fail = false; state.asked = 0; });

  it('waits with its skeleton, then shows itself', async () => {
    const { Hall } = await layers();
    render(<Hall />);
    expect(screen.getByTestId('floor-loading')).toBeTruthy();
    expect(await screen.findByText('the Hall itself')).toBeTruthy();
    expect(screen.queryByTestId('floor-loading')).toBeNull();
  });

  it('is there in the first render once it was fetched ahead, and is fetched once', async () => {
    const { Hall, loadLayer, loadPlace } = await layers();
    loadPlace({ layer: 'hall' });
    expect(await loadLayer('hall')).toBe(true);
    render(<Hall />);
    expect(screen.getByText('the Hall itself')).toBeTruthy();
    expect(state.asked).toBe(1);
  });

  it('says so and offers to reload when its code can not come', async () => {
    state.fail = true;
    const { Hall, loadLayer } = await layers();
    expect(await loadLayer('hall')).toBe(false);
    render(<Hall />);
    expect((await screen.findByRole('alert')).textContent).toContain('did not load');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });
});
