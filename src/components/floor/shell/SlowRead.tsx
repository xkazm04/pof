'use client';

/**
 * A place that is still being read says so after `floorReadSlow`, with a way to ask again: the reads on their way are
 * given up and sent anew (`retryReads`). Rendered only while its place waits, so being on the page is the waiting.
 */
import { useEffect, useState } from 'react';
import { UI_TIMEOUTS } from '@/lib/constants';
import { retryReads } from '../data/floorSource';
import s from './SlowRead.module.css';

/** Whether the wait for `what` is long by now, counted from the last time it was asked for. */
export function useSlowRead(what: string): { slow: boolean; again: () => void } {
  const [tries, setTries] = useState(0);
  const asked = `${what}|${tries}`;
  const [slowFor, setSlowFor] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSlowFor(asked), UI_TIMEOUTS.floorReadSlow);
    return () => clearTimeout(t);
  }, [asked]);
  return { slow: slowFor === asked, again: () => { retryReads(); setTries((n) => n + 1); } };
}

export function SlowRead({ what }: { what: string }) {
  const { slow, again } = useSlowRead(what);
  return (
    <div role="status" className={slow ? s.slow : undefined} data-role={slow ? 'slow-read' : undefined}>
      {slow ? <>This is taking longer than usual. <button type="button" onClick={again}>Try again</button></> : null}
    </div>
  );
}
