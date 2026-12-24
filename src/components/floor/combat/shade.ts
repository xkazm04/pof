import type { CombatValue } from '@/lib/floor/model/combat';
import type { Scale } from './model';

/** What a cell wears: its step of the grid, or one of the two things that are no number. */
export const cellLook = (v: CombatValue, scale: Scale): string => (v === null ? 'none' : v === 'alive' ? 'alive' : String(scale.step(v)));
