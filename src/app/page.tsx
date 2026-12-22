'use client';

import { NewHome } from '@/components/layout-lab/NewHome';
import { useLeaveGuard } from '@/hooks/useLeaveGuard';

/**
 * Root page: the lab, whose Cockpit Overview is the Floor Plan. The legacy shell
 * (`?legacy=1`) was deleted 2026-12-22 (docs/architecture/pipelines-descope-plan.md, A3a).
 * The leave guard lives here, above the lab.
 */
export default function Home() {
  useLeaveGuard();
  return <NewHome />;
}
