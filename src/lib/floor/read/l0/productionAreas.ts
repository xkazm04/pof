/**
 * L0 areas from the agent-written production parts (WP-S2): Achievements (from `production.achievements`: measured
 * when every achievement is proven in the build, partial before). Generic over data shapes, never a game id.
 */
import type { AchievementsPart } from '@pof-std/contracts';
import type { FloorL0Area } from '@/lib/floor/types';
import { compact } from '../derive';

/** The Achievements L0 area: measured when every achievement is implemented with evidence, partial before. */
export function achievementsArea(part: AchievementsPart | undefined): FloorL0Area | undefined {
  if (!part) return undefined;
  const n = part.items.length;
  const proven = part.items.filter((a) => a.stages.implemented === 'done').length;
  const wired = part.items.filter((a) => a.stages.implemented === 'partial').length;
  const state = n > 0 && proven === n ? 'measured' : n > 0 ? 'partial' : 'no-source';
  return compact({
    id: 'achievements', group: 'story', label: 'Achievements', state,
    metrics: n ? [{ label: 'achievements authored', value: n, breakdown: { proven, 'wired, unproven': wired, 'not built': n - proven - wired } }] : [],
    note: state === 'partial' ? `${proven} of ${n} proven in the build${part.planned ? `; ${part.planned.value} planned` : ''}` : state === 'no-source' ? 'no achievement written yet' : undefined,
    source: `${part.source} (setProduction achievements)`,
  }) as FloorL0Area;
}
