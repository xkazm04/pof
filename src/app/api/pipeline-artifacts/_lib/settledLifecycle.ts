import { createTouched, realArtifactIO } from '@/lib/catalog/acceptance/regrade';

/**
 * Re-derive the stored lifecycle of every entity a drain or settle wrote a verdict to, once each.
 * A drained gate is the only evidence that makes an entity `verified` (and a failing one the most
 * direct reason it is not), and `applyVerdict` writes the artifact alone. Best-effort per entity,
 * as in the sweeps: the verdict is stored either way.
 */
export function syncSettledLifecycle(gates: readonly { catalogId: string; entityId: string }[]): void {
  const touched = createTouched();
  for (const g of gates) touched.add(g.catalogId, g.entityId);
  touched.flush(realArtifactIO.syncLifecycle);
}
