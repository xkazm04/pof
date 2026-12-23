/**
 * L0 areas from the agent-written production parts (WP-S2): Achievements (from `production.achievements`). Generic over
 * data shapes, never a game id. An achievement has no field that names a file, so a stage reported done is a report and
 * none counts as proven (`@/lib/game-status/proof`).
 */
import type { AchievementsPart } from '@pof-std/contracts';
import type { FloorL0Area } from '@/lib/floor/types';
import { compact } from '../derive';

/** The Achievements L0 area: what is authored, and how far its writer says each one is built. */
export function achievementsArea(part: AchievementsPart | undefined): FloorL0Area | undefined {
  if (!part) return undefined;
  const n = part.items.length;
  const built = part.items.filter((a) => a.stages.implemented === 'done').length;
  const wired = part.items.filter((a) => a.stages.implemented === 'partial').length;
  const state = n > 0 ? 'partial' : 'no-source';
  return compact({
    id: 'achievements', group: 'story', label: 'Achievements', state,
    metrics: n ? [{ label: 'achievements authored', value: n, breakdown: { proven: 0, 'reported built': built, 'wired, unproven': wired, 'not built': n - built - wired } }] : [],
    note: n ? `${built} of ${n} reported built; none names a file that shows it${part.planned ? `; ${part.planned.value} planned` : ''}` : 'no achievement written yet',
    source: `${part.source} (setProduction achievements)`,
  }) as FloorL0Area;
}
