/** The time, recounted while something is working: how long a council seat or a thought's part has been at it. */
import { useEffect, useState } from 'react';
import { UI_TIMEOUTS } from '@/lib/constants';

export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, UI_TIMEOUTS.hallClockTick);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [running]);
  return now;
}
