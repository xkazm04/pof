'use client';

/**
 * What is true of the whole page, said once, in a band under the header: that it shows sample data. The region is
 * always mounted, so a screen reader is told once when a line arrives.
 */
import s from './PageNotice.module.css';
import { withoutSample } from './sample';

export function PageNotice({ sample }: { sample: boolean }) {
  return (
    <div className={s.band} role="status" data-role="page-notice">
      {sample && (
        <>
          <p className={s.line}>Sample data: nothing here comes from your game, and nothing you answer is saved.</p>
          <a className={s.action} href={typeof window === 'undefined' ? '/' : withoutSample(window.location.href)}>Show my game</a>
        </>
      )}
    </div>
  );
}
