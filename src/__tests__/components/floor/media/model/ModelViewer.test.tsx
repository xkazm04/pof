/** The 3D viewer where a browser gives no 3D (this test has none), the still of a model, and two cameras as one. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ModelViewer from '@/components/floor/media/model/ModelViewer';
import { ModelStill } from '@/components/floor/media/ModelStill';
import { ViewLink, type Stand } from '@/components/floor/media/model/link';

const askStill = vi.hoisted(() => vi.fn());
vi.mock('@/components/floor/media/model/still', () => ({ askStill }));

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); askStill.mockReset(); });

describe('ModelViewer', () => {
  it('says that the browser cannot draw 3D and what stands in for it, and can be asked again', async () => {
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    render(<ModelViewer path="a/lamp.glb" urlOf={(p) => `/m/${p}`} name="Lamp" />);
    expect((await screen.findByRole('alert')).textContent).toContain('This browser cannot draw 3D here');
    expect(fetched).not.toHaveBeenCalled();
    expect(document.querySelector('canvas')?.getAttribute('aria-label')).toBe('3D model of Lamp');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('alert');
    expect(document.querySelectorAll('canvas')).toHaveLength(1);
  });
});

describe('ModelStill', () => {
  const still = (path: string) => <ModelStill path={path} urlOf={(p) => `/m/${p}`}><b>3D model</b></ModelStill>;
  it('keeps the mark until the picture is drawn, and for good when none can be', async () => {
    let tell: (src?: string) => void = () => undefined;
    askStill.mockImplementation((_p: string, _u: unknown, t: typeof tell) => { tell = t; return vi.fn(); });
    const { container, rerender } = render(still('a.glb'));
    expect(container.textContent).toBe('3D model');
    await waitFor(() => expect(askStill).toHaveBeenCalledTimes(1));
    act(() => tell('blob:1'));
    expect(container.querySelector('img')?.getAttribute('src')).toBe('blob:1');
    expect(container.textContent).toBe('');
    rerender(still('broken.glb'));
    expect(container.textContent).toBe('3D model');
    await waitFor(() => expect(askStill).toHaveBeenCalledTimes(2));
    act(() => tell(undefined));
    expect(container.textContent).toBe('3D model');
    expect(askStill).toHaveBeenCalledTimes(2);
  });
  it('stops waiting when it is gone from the page', async () => {
    const stop = vi.fn();
    askStill.mockReturnValue(stop);
    const { unmount } = render(still('a.glb'));
    await waitFor(() => expect(askStill).toHaveBeenCalled());
    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

it('two cameras move as one: a new one takes the place of the others, and nobody follows itself', () => {
  const link = new ViewLink(), a = vi.fn(), b = vi.fn(), at: Stand = { theta: 1, phi: 1, reach: 0.5, shift: [0, 0, 0] };
  link.join(a);
  expect(a).not.toHaveBeenCalled();
  link.move(a, at);
  expect(a).not.toHaveBeenCalled();
  const leave = link.join(b);
  expect(b).toHaveBeenCalledWith(at);
  link.move(b, { ...at, theta: 2 });
  expect(a).toHaveBeenCalledWith({ ...at, theta: 2 });
  leave();
  link.move(a, at);
  expect(b).toHaveBeenCalledTimes(1);
});
