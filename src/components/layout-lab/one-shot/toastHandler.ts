'use client';

import { toast } from 'sonner';
import { eventBus } from '@/lib/event-bus';
import { useOneShotLabStore } from '@/stores/oneShotLabStore';

export function setupOneShotToastHandler(): () => void {
  const unsubs: Array<() => void> = [];

  unsubs.push(
    eventBus.on('oneshot.completed', ({ payload }) => {
      const { passed, failed, skipped, deferred, catalogId, entityId, jobName } = payload;
      // `completed` fires for every run that is not ALL failures — a partial run is a warning,
      // never a green success check over failed steps.
      (failed > 0 ? toast.warning : toast.success)(
        `${jobName}: ${passed} passed · ${failed} failed · ${skipped} skipped · ${deferred} deferred`,
        {
          duration: 8000,
          action: {
            label: 'Open',
            onClick: () =>
              useOneShotLabStore.getState().setPendingNavigation({ catalogId, entityId }),
          },
        },
      );
    }),
  );

  unsubs.push(
    eventBus.on('oneshot.failed', ({ payload }) => {
      const { jobName, stepIndex, totalSteps, error } = payload;
      // The event always carries a step number, but only a stop happened AT that step: when every
      // step failed the number is just the last one.
      toast.error(
        error === 'all steps failed' ? `${jobName}: all ${totalSteps} steps failed`
          : error === 'cancelled' ? `${jobName}: cancelled at step ${stepIndex + 1} of ${totalSteps}`
          : `${jobName}: failed at step ${stepIndex + 1} of ${totalSteps}: ${error}`,
      );
    }),
  );

  return () => unsubs.forEach((u) => u());
}
