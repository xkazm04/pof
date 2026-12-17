'use client';
/* The client half of the Crate: an empty host the WebGL canvas is created in, and the effect that runs the story.
   Everything the story starts (frame loop, listeners, tune, GL context) is torn down on unmount. */
import { useEffect, useRef } from 'react';
import { openAgent } from '@m/shelf/agent/openAgent';
import { PHONE_PATH, splitEnv, wantsPhone } from './deviceSplit';
import { startStory } from './story';

export function CrateStage() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current, root = el?.closest<HTMLElement>('.crate');
    if (!el || !root) return;
    /* the inline split script only runs on a full page load; a client-side navigation lands here first */
    if (wantsPhone(splitEnv())) {
      location.replace(PHONE_PATH + location.hash);
      return;
    }
    return startStory({ root, host: el, openAgent: () => openAgent() });
  }, []);
  return <div ref={host} className="crate-host" />;
}
