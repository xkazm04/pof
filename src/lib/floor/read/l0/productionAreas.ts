/**
 * L0 areas from the agent-written production parts (WP-S2): Achievements (from `production.achievements`). Generic over
 * data shapes, never a game id. A stage reported done is a report: an achievement counts as proven only when its `proof`
 * names a file Poof can read (`@/lib/game-status/proof`).
 */
import type { AchievementsPart } from '@pof-std/contracts';
import type { FloorL0Area } from '@/lib/floor/types';
import { achievementProof, type ProofRead } from '@/lib/game-status/proof';
import { compact } from '../derive';

/** The Achievements L0 area: what is authored, what is proven, and how far the writer says the rest is built. */
export function achievementsArea(part: AchievementsPart | undefined, file: ProofRead): FloorL0Area | undefined {
  if (!part) return undefined;
  const n = part.items.length;
  const proven = part.items.filter((a) => achievementProof(a, file).proven).length;
  const reported = part.items.filter((a) => a.stages.implemented === 'done').length - proven;
  const wired = part.items.filter((a) => a.stages.implemented === 'partial').length;
  const state = !n ? 'no-source' : proven === n ? 'measured' : 'partial';
  const gap = reported ? `; ${reported} reported built with no file Poof can read` : '';
  return compact({
    id: 'achievements', group: 'story', label: 'Achievements', state,
    metrics: n ? [{ label: 'achievements authored', value: n, breakdown: { proven, 'reported built': reported, 'wired, unproven': wired, 'not built': n - proven - reported - wired } }] : [],
    note: n ? `${proven} of ${n} proven${gap}${part.planned ? `; ${part.planned.value} planned` : ''}` : 'no achievement written yet',
    source: `${part.source} (setProduction achievements)`,
  }) as FloorL0Area;
}
