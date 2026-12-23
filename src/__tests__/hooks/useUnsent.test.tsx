import { afterEach, expect, it } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useHasUnsent, useUnsent } from '@/hooks/useUnsent';

afterEach(() => { cleanup(); window.sessionStorage.clear(); });

it('keeps text per place, and lets go of it when it is changed back or forgotten', () => {
  const one = renderHook(() => useUnsent('a', ''));
  act(() => one.result.current[1]('half'));
  one.unmount();
  expect(renderHook(() => useUnsent('b', '')).result.current[0]).toBe('');
  const again = renderHook(() => useUnsent('a', ''));
  expect(again.result.current[0]).toBe('half');
  act(() => again.result.current[1](''));
  expect(window.sessionStorage.length).toBe(0);
  act(() => again.result.current[1]('more'));
  act(() => again.result.current[2]());
  expect(again.result.current[0]).toBe('');
  expect(window.sessionStorage.length).toBe(0);
});

it('a new starting value wins over text typed over the old one', () => {
  const one = renderHook(() => useUnsent('a', 'tone: earned'));
  act(() => one.result.current[1]('tone: earned, worn'));
  one.unmount();
  expect(renderHook(() => useUnsent('a', 'Fix: name the grip')).result.current[0]).toBe('Fix: name the grip');
  expect(renderHook(() => useUnsent('a', 'tone: earned')).result.current[0]).toBe('tone: earned, worn');
});

it('never carries the text of one place into another under the same component', () => {
  const h = renderHook(({ k }: { k: string }) => useUnsent(k, ''), { initialProps: { k: 'a' } });
  act(() => h.result.current[1]('for a'));
  h.rerender({ k: 'b' });
  expect(h.result.current[0]).toBe('');
  act(() => h.result.current[1]('for b'));
  h.rerender({ k: 'a' });
  expect(h.result.current[0]).toBe('for a');
});

it('without a place it keeps nothing, and an unreadable copy is ignored', () => {
  const h = renderHook(() => useUnsent(null, ''));
  act(() => h.result.current[1]('typed'));
  expect(h.result.current[0]).toBe('typed');
  expect(window.sessionStorage.length).toBe(0);
  window.sessionStorage.setItem('pof:unsent:a', '{ not json');
  expect(renderHook(() => useUnsent('a', 'start')).result.current[0]).toBe('start');
});

it('says which places hold unsent text', () => {
  const has = renderHook(() => useHasUnsent());
  const h = renderHook(() => useUnsent('a', { title: '' }));
  expect(has.result.current('a')).toBe(false);
  act(() => h.result.current[1]({ title: 'x' }));
  expect(has.result.current('a')).toBe(true);
  act(() => h.result.current[2]());
  expect(has.result.current('a')).toBe(false);
});
