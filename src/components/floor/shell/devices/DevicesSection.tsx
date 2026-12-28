'use client';

/** The devices the owner let in, each with when and a Remove. */
import { useState } from 'react';
import type { ApprovedDevice, DeviceMe } from '@/lib/devices/wire';
import { sinceWords } from '../PageNotice';
import { removeDevice, useDeviceList, useDeviceMe } from './client';
import s from './Devices.module.css';

function Device({ device, onRemove }: { device: ApprovedDevice; onRemove: () => void }) {
  return (
    <li className={s.device}>
      <span><b>{device.name}</b><small>Allowed {sinceWords(device.approvedAt)}, last used {sinceWords(device.lastUsedAt)}</small></span>
      <button type="button" className={s.button} aria-label={`Remove ${device.name}`} onClick={onRemove}>Remove</button>
    </li>
  );
}

function Owned({ gameId }: { gameId: string }) {
  const { list, error, reread } = useDeviceList(gameId, null);
  const [said, setSaid] = useState<string | null>(null);
  const remove = (id: string) => { void removeDevice(gameId, id).then((r) => { setSaid(r.ok ? null : r.error); reread(); }); };
  return (
    <>
      {(said ?? error) && <p role="status">{said ?? error}</p>}
      {list && list.devices.length === 0 && <p>No other device can open this Poof. A device on your network asks from its own screen.</p>}
      {list && list.devices.length > 0 && <ul className={s.devices}>{list.devices.map((d) => <Device key={d.id} device={d} onRemove={() => remove(d.id)} />)}</ul>}
      <p className={s.note}>A removed device is refused from its next request on. Over plain http, somebody who can read your network{'\u2019'}s traffic could copy a device{'\u2019'}s access.</p>
    </>
  );
}

const elsewhere = (me: DeviceMe): string =>
  `${me.canAct ? 'This device is allowed to look and answer.' : 'This device can look, not answer.'} Devices are listed and removed on the computer Poof runs on.`;

export function DevicesSection({ gameId }: { gameId: string }) {
  const { me } = useDeviceMe();
  return (
    <section className={s.section} aria-labelledby="devices-title" data-testid="devices-section">
      <h3 id="devices-title">Devices</h3>
      {me && (me.here && me.canAct ? <Owned gameId={gameId} /> : <p>{elsewhere(me)}</p>)}
    </section>
  );
}
