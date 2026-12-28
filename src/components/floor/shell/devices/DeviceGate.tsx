'use client';

/**
 * What a device that was not let in sees instead of any page: that this Poof is private, and the way to ask. The server
 * gives it nothing else (`src/proxy.ts`), so there is no game here to name.
 */
import { UI_TIMEOUTS } from '@/lib/constants';
import '../../tokens/tokens.generated.css';
import h from '../../home/HomeNotice.module.css';
import { poofTitle, usePageTitle } from '../pageTitle';
import { useAsk, type Asking } from './client';
import s from './Devices.module.css';

const TITLE = 'This Poof is private';
const MINUTES = UI_TIMEOUTS.deviceRequestLife / 60_000;

/** How the last question ended, or null when there was none. */
function endedAs(asking: Asking): string | null {
  switch (asking.step) {
    case 'refused': return 'The computer refused this device.';
    case 'gone': return 'Nobody answered in time.';
    case 'failed': return asking.error;
    default: return null;
  }
}

export function DeviceGate({ onAllowed }: { onAllowed: () => void }) {
  usePageTitle(poofTitle(TITLE));
  const { asking, ask } = useAsk(onAllowed);
  const ended = endedAs(asking);
  return (
    <main className={h.root} data-floor-theme="universal" data-testid="device-gate">
      <div className={h.page}>
        <h1>{TITLE}</h1>
        <p>It shows games in the making, so it opens only on the computer it runs on and on devices allowed there.</p>
        <div role="status">
          {asking.step === 'waiting' && (
            <>
              <p>Your code is</p>
              <p className={s.bigCode}>{asking.code}</p>
              <p>On the computer Poof runs on, open the Floor Plan and allow the device with this code. This page goes on by itself. The code holds for {MINUTES} minutes.</p>
            </>
          )}
          {asking.step === 'allowed' && <p>Allowed. Opening the Floor Plan{'\u2026'}</p>}
          {ended && <p>{ended}</p>}
        </div>
        {asking.step !== 'waiting' && asking.step !== 'allowed' && (
          <div className={h.row}>
            <button type="button" className={h.solid} disabled={asking.step === 'sending'} onClick={ask}>{ended ? 'Ask again' : 'Ask to use this device'}</button>
          </div>
        )}
      </div>
    </main>
  );
}
