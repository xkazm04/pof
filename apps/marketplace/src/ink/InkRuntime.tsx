'use client';
// Mounts Ink to Life's behaviour on the served markup (the nearest `.ink` root) and tears it all down on
// unmount: listeners, the animation loop, timers, audio and every node the runtime added.
import { useEffect, useRef } from 'react';
import { openAgent } from '@m/shelf/agent/openAgent';
import { startInk } from './runtime/start';

export function InkRuntime({ frameworks }: { frameworks: readonly string[] }) {
  const anchor = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const page = anchor.current?.closest<HTMLElement>('.ink');
    if (!page) return;
    return startInk(page, { frameworks, openAgent: () => openAgent() });
  }, [frameworks]);
  return <span ref={anchor} hidden />;
}
