/**
 * The combat tables and arena stations Poof reads from a game whose files it knows (client-safe: no fs). A table that is
 * not there is `state: 'missing'` with where it was expected.
 */

export type CombatTableKey = 'weapons' | 'melee' | 'enemies' | 'powers';
export const COMBAT_TABLE_KEYS: readonly CombatTableKey[] = ['weapons', 'melee', 'enemies', 'powers'];

/** Where a read came from: the game root (`main`) or one lane's worktree. */
export interface CombatSource { id: string; label: string }

export interface CombatTable {
  key: CombatTableKey;
  state: 'ok' | 'missing' | 'invalid';
  /** `missing`: the paths looked in. `invalid`: why the file has no rows. */
  reason?: string;
  /** Relative path inside the source, always set. */
  file: string;
  from?: CombatSource;
  columns: string[];
  /** Columns left out of `columns` (a table wider than the cap). */
  hiddenColumns: number;
  /** Rows left out of `rows` (a table longer than the cap). Omitted when none is. */
  hiddenRows?: number;
  rows: Array<{ label?: string; values: Record<string, string | number | boolean> }>;
}

/** `kills`: how many kills the seconds average (set for the arena's per-spawn lists). */
export interface TtkPoint { weapon: string; rangeM: number; seconds: number; kills?: number }

/** One lane's station file in the arena's stations folder. Counts are omitted when the file has no such list. */
export interface ArenaStation {
  file: string;
  from: CombatSource;
  id?: string; name?: string; area?: string;
  spawns?: number; props?: number; tuningKeys?: number; measurements?: number;
  /** The file could not be read as JSON. */
  unreadable?: boolean;
}
export interface StationsRead { dir: string; items: ArenaStation[]; expected: string }
