'use client';

/**
 * What is true of the whole page, said once, in a band under the header: that the address could not be read, that it shows sample data, that its facts may
 * be old (`./useTrouble`), or that the game's theme file can not be used. The region is always mounted, so a screen
 * reader is told once when a line arrives.
 */
import s from './PageNotice.module.css';
import { withoutSample } from './sample';
import { StartPoof, notAnswering } from '../shared/StartPoof';
import type { Trouble } from './useTrouble';

/** The time of day, with the date when it was not today. */
export function sinceWords(at: number, now = Date.now()): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date(now).toDateString() ? time : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`;
}

export interface PageNoticeProps {
  sample: boolean;
  /** The address named a place that can not be read; the plan is shown. */
  unread?: boolean;
  stale?: Trouble['stale'];
  theme?: string | null;
  onRetry?: () => void;
}

export function PageNotice({ sample, unread, stale, theme, onRetry }: PageNoticeProps) {
  return (
    <div className={s.band} role="status" data-role="page-notice">
      {unread && <p className={s.line} data-role="unread-line">This link names a place Poof can not read, so this is the floor plan.</p>}
      {sample && (
        <>
          <p className={s.line}>Sample data: nothing here comes from your game, and nothing you answer is saved.</p>
          <a className={s.action} href={typeof window === 'undefined' ? '/' : withoutSample(window.location.href)}>Show my game</a>
        </>
      )}
      {stale && (
        <>
          <p className={s.line} data-role="stale-line">These facts may be old, not refreshed since {sinceWords(stale.since)}: {stale.why}.</p>
          <button type="button" className={s.action} onClick={onRetry}>Try again</button>
          {notAnswering(stale.why) && <details className={s.how}><summary>How to start Poof</summary><StartPoof /></details>}
        </>
      )}
      {theme && <p className={s.line} data-role="theme-line">The game{'\u2019'}s own look is off, Poof shows its normal one. {theme}</p>}
    </div>
  );
}
