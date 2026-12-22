'use client';

import { useEffect } from 'react';
import { leaveRisk, type LeaveSources } from '@/lib/shell/leaveRisk';
import { getPaneHolds } from '@/hooks/usePaneHold';
import { useCLIPanelStore } from '@/components/cli/store/cliPanelStore';
import { useOneShotJobStore } from '@/stores/oneShotJobStore';

/**
 * The leave guard — a root-hosted service. `page.tsx` hosts it above the lab. Sources are read AT
 * the event (`getState()` / `getPaneHolds()`), so it costs no subscription and no render.
 */
function currentLeaveSources(): LeaveSources {
  return {
    sessions: useCLIPanelStore.getState().sessions,
    holds: getPaneHolds(),
    oneShotPhase: useOneShotJobStore.getState().phase,
  };
}

/** Ask the browser to confirm a close / reload while anything `leaveRisk('unload')` names is in flight. */
export function useLeaveGuard(): void {
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (leaveRisk('unload', currentLeaveSources()).length > 0) e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);
}
