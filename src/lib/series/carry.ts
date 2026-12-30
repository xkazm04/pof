import type { CanonEntry } from '@/lib/series/canonShape';
import type { Series } from '@/lib/series/seriesShape';

export const CARRY_STATES = ['against', 'not said', 'changed', 'left out', 'kept', 'not expected'] as const;
export type CarryState = typeof CARRY_STATES[number];
export interface Stand {
  entry: string;
  game: string;
  state: 'kept' | 'changed' | 'left out';
  node?: string;
  why?: string;
  says?: string;
  outcomes?: Record<string, string>;
  by: string;
  at: string;
}
export interface CarryWorld {
  nodeThere(game: string, node: string): boolean;
  broken(game: string, entry: string): string | undefined;
}
export interface EntryCarry { entry: string; state: CarryState; says: string; what?: string; stand?: Stand }
export interface PartCarry { game: string; counts: Record<CarryState, number>; entries: EntryCarry[] }

export function carryOf(series: Series, canon: readonly CanonEntry[], stands: readonly Stand[], world: CarryWorld): PartCarry[] {
  const partIndex = new Map(series.parts.map(({ game }, index) => [game, index]));
  const latest = new Map<string, Map<string, Stand>>();
  for (const stand of stands) {
    let byEntry = latest.get(stand.game);
    if (!byEntry) latest.set(stand.game, byEntry = new Map());
    byEntry.set(stand.entry, stand);
  }
  const current = new Map<string, string>();
  return series.parts.map(({ game, place }, index) => {
    const groups = new Map<CarryState, EntryCarry[]>(CARRY_STATES.map((state) => [state, []]));
    const counts = { against: 0, 'not said': 0, changed: 0, 'left out': 0, kept: 0, 'not expected': 0 };
    for (const entry of canon) {
      if (!holdsIn(entry, game, index, partIndex)) continue;
      const stand = latest.get(game)?.get(entry.id);
      const broken = place === 'other' ? undefined : world.broken(game, entry.id);
      const missing = entry.stands === 'all' && place !== 'other'
        ? entry.outcomes?.filter(({ id }) => !Object.hasOwn(stand?.outcomes ?? {}, id) || !stand?.outcomes?.[id]?.trim())
        : undefined;
      const missingWhat = missing?.length ? `No stand for outcome ${missing.map(({ id }) => id).join(', ')}.` : undefined;
      let state: CarryState;
      let what: string | undefined;
      if (place === 'other') state = 'not expected';
      else if (stand && missingWhat) { state = 'not said'; what = missingWhat; }
      else if (broken) { state = 'against'; what = broken; }
      else if (stand?.state === 'kept' && (!stand.node || !world.nodeThere(game, stand.node))) {
        state = 'against';
        what = stand.node ? `The node "${stand.node}" is gone.` : 'No node shows what was kept.';
      } else {
        state = stand?.state ?? 'not said';
        what = missingWhat;
      }
      if (state === 'changed' && stand?.says) current.set(entry.id, stand.says);
      groups.get(state)?.push({
        entry: entry.id, state, says: current.get(entry.id) ?? entry.says,
        ...(what ? { what } : {}), ...(stand && place !== 'other' ? { stand } : {}),
      });
      counts[state]++;
    }
    return { game, counts, entries: [...groups.values()].flat() };
  });
}

export function holdsIn(entry: CanonEntry, game: string, index: number, partIndex: ReadonlyMap<string, number>): boolean {
  const since = partIndex.get(entry.since);
  const until = entry.until === undefined ? undefined : partIndex.get(entry.until);
  return entry.from.game !== game && since !== undefined && since <= index
    && (entry.until === undefined || (until !== undefined && until >= index));
}
