'use client';

/**
 * The band under a room's mast: what is wrong here and what waits for the owner (`roomTroubles`), worst first, a few at
 * a time. Each item with a place is a link to it. Nothing to say = no band.
 */
import { useState } from 'react';
import { floorHref } from '@/lib/floor/url';
import { navigate } from '../../shell/route';
import { RecordLink } from '../punchcard/PunchRow';
import type { Trouble } from './roomTroubles';
import s from './troubles.module.css';

const SHOWN = 3;
const MARK: Readonly<Record<Trouble['kind'], string>> = { unread: '!', fails: '\u00D7', lost: '!', problem: '!', waits: '?' };

export function TroubleBand({ gameId, items }: { gameId: string; items: readonly Trouble[] }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  // One more than fits takes the line the button would have taken.
  const cut = items.length > SHOWN + 1;
  const shown = all || !cut ? items : items.slice(0, SHOWN);
  return (
    <section className={s.band} aria-label="What needs a look in this room" data-role="l1-troubles">
      <ul data-all={all || undefined}>
        {shown.map((t) => (
          <li key={t.key} data-kind={t.kind}>
            <i aria-hidden="true">{MARK[t.kind]}</i>
            <span>{t.text}</span>
            {t.links.map((l) => (
              <RecordLink key={l.label} className={s.go} href={floorHref({ gameId, at: l.at })} onOpen={() => navigate(l.at)}>{l.label}</RecordLink>
            ))}
          </li>
        ))}
      </ul>
      {cut && <button type="button" className={s.more} aria-expanded={all} onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show ${items.length - SHOWN} more`}</button>}
    </section>
  );
}
