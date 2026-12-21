'use client';

import { useCallback, useLayoutEffect, useRef } from 'react';

/** A callback whose identity never changes and which always runs the latest closure: a memoised layer keeps its props. */
export function useStable<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const live = useRef(fn);
  useLayoutEffect(() => { live.current = fn; });
  return useCallback((...args: A) => live.current(...args), []);
}
