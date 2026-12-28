'use client';

/**
 * The devices that ask, on the owner's page. Nothing here takes the focus, and Allow ignores a press for a moment
 * after a question appears, so a click or key meant for the page under it lets nobody in.
 */
import { useEffect, useState } from 'react';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { DeviceRequest } from '@/lib/devices/wire';
import { answerDevice, useDeviceList } from './client';
import s from './Devices.module.css';

function Ask({ request, onAnswer }: { request: DeviceRequest; onAnswer: (allow: boolean) => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setArmed(true), UI_TIMEOUTS.arrivalGuard);
    return () => clearTimeout(id);
  }, []);
  return (
    <li className={s.ask}>
      <p className={s.line}>
        A device asks to open this Poof and answer for you. Code <b className={s.code}>{request.code}</b>. It says it is {'\u201C'}{request.name}{'\u201D'} (not verified).
        Allow it only if it shows the same code.
      </p>
      <button type="button" className={s.button} onClick={() => onAnswer(false)}>Refuse</button>
      <button type="button" className={s.button} data-allow="" aria-disabled={!armed} onClick={() => { if (armed) onAnswer(true); }}>Allow</button>
    </li>
  );
}

export function OwnerAsks({ gameId }: { gameId: string }) {
  const { list, reread } = useDeviceList(gameId, UI_TIMEOUTS.devicePoll);
  const [said, setSaid] = useState<string | null>(null);
  const answer = (id: string, allow: boolean) => {
    void answerDevice(gameId, id, allow).then((r) => { setSaid(r.ok ? null : r.error); reread(); });
  };
  const requests = list?.requests ?? [];
  return (
    <div className={s.band} role="alert" data-testid="device-asks">
      {requests.length > 0 && <ul className={s.asks}>{requests.map((r) => <Ask key={r.id} request={r} onAnswer={(allow) => answer(r.id, allow)} />)}</ul>}
      {said && <p className={s.line}>{said}</p>}
    </div>
  );
}
