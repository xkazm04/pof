import { afterEach, expect, it } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { useSteady } from '@/components/floor/media/useSteady';

afterEach(cleanup);

it('keeps a playing file until it stops, and switches to another file at once', () => {
  const h = renderHook(({ src, on }) => useSteady(src, on), { initialProps: { src: '/m?path=a', on: true } });
  h.rerender({ src: '/m?path=a&r=2', on: true });
  expect(h.result.current).toBe('/m?path=a');
  h.rerender({ src: '/m?path=a&r=2', on: false });
  expect(h.result.current).toBe('/m?path=a&r=2');
  h.rerender({ src: '/m?path=b', on: true });
  expect(h.result.current).toBe('/m?path=b');
});
