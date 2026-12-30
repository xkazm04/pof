'use client';

/**
 * A band under the header, on every layer. On the computer Poof runs on: that a device asks, with its code, and Refuse or
 * Allow. At that computer under another address than `localhost` the browser sends no proof that this is the page, so the
 * band says it can look and not answer, with the way to ask. A device that was not let in never gets here (`DeviceGate`).
 */
import { useState } from 'react';
import { useAsk, useDeviceMe } from './client';
import { OwnerAsks } from './OwnerAsks';
import s from './Devices.module.css';

function LookOnly({ onAllowed }: { onAllowed: () => void }) {
  const { asking, ask } = useAsk(onAllowed);
  const open = asking.step === 'waiting' || asking.step === 'sending';
  return (
    <div className={s.band} role="status" data-testid="device-look-only">
      {asking.step === 'waiting' ? (
        <p className={s.line}>Your code is <b className={s.code}>{asking.code}</b>. On the computer Poof runs on, open the Floor Plan and allow the device with this code.</p>
      ) : (
        <p className={s.line}>
          This device can look, not answer.
          {asking.step === 'refused' && ' The computer refused it.'}
          {asking.step === 'gone' && ' Nobody answered in time.'}
          {asking.step === 'failed' && ` ${asking.error}`}
        </p>
      )}
      {!open && <button type="button" className={s.button} onClick={ask}>Ask to use this device</button>}
    </div>
  );
}

export function DeviceBand({ gameId }: { gameId: string }) {
  const { me, reread } = useDeviceMe();
  const [allowed, setAllowed] = useState(false);
  const [onAllowed] = useState(() => () => { setAllowed(true); reread(); });
  if (!me) return null;
  if (!me.canAct) return <LookOnly onAllowed={onAllowed} />;
  if (me.here) return <OwnerAsks gameId={gameId} />;
  return allowed ? <div className={s.band} role="status"><p className={s.line}>Allowed. You can answer from this device now.</p></div> : null;
}
