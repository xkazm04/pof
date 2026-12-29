'use client';

import { useCallback, useEffect, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { parseFloorAddress } from '@/lib/floor/url';
import type { NetNeighbor, NodeAnswer } from '@/lib/game-net/net';
import { PlaceLink } from '@/components/floor/shared/PlaceLink';
import type { FloorSource } from '@/components/floor/data/floorSource';
import page from '@/components/floor/shared/Page.module.css';
import styles from './GameNet.module.css';

export const netBase = (gameId: string) => '/api/games/' + encodeURIComponent(gameId);

export function useNetRead<T>(url: string | null, get = tryApiFetch<T>) {
  const [answer, setAnswer] = useState<{ url: string; result: Awaited<ReturnType<typeof tryApiFetch<T>>> }>();
  useEffect(() => {
    if (!url) return;
    let live = true;
    void get(url).then((result) => { if (live) setAnswer({ url, result }); });
    return () => { live = false; };
  }, [url, get]);
  return answer?.url === url ? answer.result : undefined;
}

export function NetDoor({ href, name }: { href?: string; name: string }) {
  const address = href ? parseFloorAddress(new URL(href, 'http://localhost').search) : null;
  return address?.ok ? <PlaceLink at={address.data.at}>{name}</PlaceLink> : <span>{name}</span>;
}

function NeighborsList({ title, rows }: { title: string; rows: NetNeighbor[] }) {
  const [limit, setLimit] = useState(20);
  const links = rows.filter((r) => r.how !== 'speaks-of');
  const hints = rows.filter((r) => r.how === 'speaks-of');
  const list = (items: NetNeighbor[]) => <ul>{items.map((r) =>
    <li key={JSON.stringify([r.from, r.to, r.how, r.why])}><NetDoor href={r.href} name={r.node.name} /> <span>{r.why}</span></li>)}</ul>;
  return <section><h3>{title}<span>{rows.length}</span></h3>
    {!rows.length && <p>Nothing recorded.</p>}
    {!!links.length && list(links.slice(0, limit))}
    {!!hints.length && <details><summary>Name hints ({hints.length})</summary><p>A name in a text, not a link.</p>{list(hints.slice(0, limit))}</details>}
    {Math.max(links.length, hints.length) > limit && <button type="button" className={page.again} onClick={() => setLimit(limit + 20)}>Show more</button>}
  </section>;
}

export function NetConnections({ gameId, id, brief, readNode }: { gameId: string; id: string; brief?: boolean; readNode?: FloorSource['netNode'] }) {
  const base = netBase(gameId);
  const query = encodeURIComponent(id);
  const get = useCallback((url: string) => readNode ? readNode(gameId, id) : tryApiFetch<NodeAnswer>(url), [gameId, id, readNode]);
  const read = useNetRead<NodeAnswer>(base + '/net/node?id=' + query, get);
  const connected = read?.ok && Array.isArray(read.data?.standsOn) && Array.isArray(read.data.standsOnIt) && Array.isArray(read.data.lost);
  const [show, setShow] = useState(false);
  const agent = useNetRead<{ text: string; tokens: number }>(show ? base + '/brief?task=Read+this+record&about=' + query : null);
  return <section className={styles.panel} aria-label="Game net">
    {!read && <p role="status">Reading connections…</p>}
    {read && !read.ok && <p role="status">Could not read connections. {read.error}</p>}
    {read?.ok && !connected && <p role="status">Could not read connections. Poof returned an unexpected answer.</p>}
    {connected && <div className={styles.both}>
      <NeighborsList title="Stands on" rows={read.data.standsOn} />
      <NeighborsList title="What stands on it" rows={read.data.standsOnIt} />
      {!!read.data.lost.length && <details><summary>Unresolved links ({read.data.lost.length})</summary><ul>
        {read.data.lost.map((r) => <li key={JSON.stringify(r)}>{r.to} — {r.why}</li>)}
      </ul></details>}
    </div>}
    {brief && <details onToggle={(e) => { if (e.currentTarget.open) setShow(true); }}><summary>What an agent is told</summary>
      {!agent && <p role="status">Reading the brief…</p>}
      {agent && !agent.ok && <p role="status">Could not read the brief. {agent.error}</p>}
      {agent?.ok && <><p>{agent.data.tokens.toLocaleString()} estimated tokens</p><pre>{agent.data.text || 'The brief is empty.'}</pre></>}
    </details>}
  </section>;
}
