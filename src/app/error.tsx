'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { BrokenCard, actionClass, technicalText } from '@/components/floor/shared/BrokenCard';
import { gameInAddress } from '@/lib/floor/url';
import { logger } from '@/lib/logger';
import { resolveSurface } from '@/lib/shell/surfaces';
import s from './brokenPage.module.css';

/** The plan of the game in the address, without the place in it (`at=`), which may be what broke. */
function planHref(): string {
  const game = typeof window === 'undefined' ? null : gameInAddress(window.location.search);
  return game ? `/?g=${encodeURIComponent(game)}` : '/';
}

/**
 * The only boundary of a whole page: there is no `global-error.tsx` and no per-page `error.tsx`. The parts of the Floor
 * Plan have their own (`floor/shell/held`); this is for what gets past them. What it says is derived from the address
 * (`@/lib/shell/surfaces`). It reads no store and no game data, which could be what crashed.
 *
 * It never tries again by itself: a silent loop would hide a fault that repeats. Both buttons are the person's act.
 */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const pathname = usePathname();
  const surface = resolveSurface(pathname);
  const { headline, body, stateClaim } = surface.crash;

  useEffect(() => {
    logger.error(`[app/error] ${surface.name} (${pathname ?? 'unknown path'}) crashed:`, error);
  }, [error, pathname, surface.name]);

  return (
    <main className={s.page} data-floor-theme="universal">
      <BrokenCard title={headline} technical={technicalText(error, surface.name)}
        actions={(
          <>
            <button type="button" className={actionClass} onClick={() => retry()}>Try again</button>
            <a className={actionClass} href={planHref()}>Open the Floor Plan</a>
          </>
        )}>
        <p>{body}</p>
        {stateClaim && <p>{stateClaim}</p>}
      </BrokenCard>
    </main>
  );
}
