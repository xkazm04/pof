'use client';

/**
 * Plays several clips one after another, each through its own <audio>. A pause, another clip of the page
 * (`useExclusivePlayback` pauses this one) or a clip that does not load ends the run; nothing is skipped unsaid.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface Clip { name: string; el: HTMLAudioElement }
export type RunState = { kind: 'idle' } | { kind: 'playing'; name: string; n: number; of: number } | { kind: 'failed'; name: string };

const IDLE: RunState = { kind: 'idle' };

export function useClipRun(): { state: RunState; start: (clips: readonly Clip[]) => void; stop: () => void } {
  const [state, setState] = useState<RunState>(IDLE);
  /** The clip that plays now, and how to stop following it. */
  const now = useRef<{ el: HTMLAudioElement; off: () => void } | null>(null);
  const leave = useCallback(() => { const was = now.current; now.current = null; was?.off(); return was?.el ?? null; }, []);
  useEffect(() => () => { leave(); }, [leave]);

  const stop = useCallback(() => { const el = leave(); setState(IDLE); el?.pause(); }, [leave]);
  const start = useCallback((clips: readonly Clip[]) => {
    leave();
    const step = (i: number) => {
      const clip = clips[i];
      if (!clip) { setState(IDLE); return; }
      const { el, name } = clip;
      const listen = new AbortController();
      const on = (event: string, then: () => void) => el.addEventListener(event, then, { signal: listen.signal });
      const failed = () => { leave(); setState({ kind: 'failed', name }); };
      now.current = { el, off: () => listen.abort() };
      on('ended', () => { leave(); step(i + 1); });
      on('pause', () => { if (!el.ended) { leave(); setState(IDLE); } }); // the end of a clip says pause first
      on('error', failed);
      setState({ kind: 'playing', name, n: i + 1, of: clips.length });
      const after = clips[i + 1]?.el;
      if (after) after.preload = 'auto'; // made while this one plays, so the next follows at once
      if (el.ended) el.currentTime = 0;
      el.play().catch(() => { if (now.current?.el === el) failed(); });
    };
    step(0);
  }, [leave]);
  return { state, start, stop };
}
