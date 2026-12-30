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
  gives?: boolean;
  confirmed?: boolean;
  by: string;
  at: string;
}
export interface CarryWorld {
  gameKnown?(game: string): boolean;
  nodeThere(game: string, node: string): boolean;
  nodeUnreadable?(game: string, node: string): boolean;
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
  const current = new Map<string, { says: string; omittedBy?: string }>();
  return series.parts.map(({ game, place }, index) => {
    const groups = new Map<CarryState, EntryCarry[]>(CARRY_STATES.map((state) => [state, []]));
    const counts = { against: 0, 'not said': 0, changed: 0, 'left out': 0, kept: 0, 'not expected': 0 };
    for (const entry of canon) {
      if (!holdsIn(entry, game, index, partIndex, series.parts)) continue;
      const stand = latest.get(game)?.get(entry.id);
      const inherited = current.get(entry.id);
      const broken = place === 'other' ? undefined : world.broken(game, entry.id);
      const missing = entry.stands === 'all' && place !== 'other'
        ? entry.outcomes?.filter(({ id }) => !Object.hasOwn(stand?.outcomes ?? {}, id) || !stand?.outcomes?.[id]?.trim())
        : undefined;
      const missingWhat = missing?.length ? `No stand for outcome ${missing.map(({ id }) => id).join(', ')}.` : undefined;
      let state: CarryState;
      let what: string | undefined;
      if (place === 'other') state = 'not expected';
      else if (stand && world.gameKnown?.(game) === false) {
        state = 'against';
        what = `Game "${game}" is no longer known to Poof.`;
      } else if (stand?.state === 'changed' && entry.weight === 'fixed' && !stand.confirmed) {
        state = 'against';
        what = 'This change to fixed canon needs owner confirmation.';
      } else if (stand && (stand.node ? !world.nodeThere(game, stand.node) : stand.state === 'kept')) {
        state = 'against';
        what = stand.node ? `The node "${stand.node}" is ${world.nodeUnreadable?.(game, stand.node) ? 'unreadable' : 'gone'}.`
          : 'No node shows what was kept.';
      } else if (broken) { state = 'against'; what = broken; }
      else if (!stand && inherited?.omittedBy) {
        state = 'not expected';
        what = `Left out by "${inherited.omittedBy}".`;
      } else if (missingWhat) { state = 'not said'; what = missingWhat; }
      else {
        state = stand?.state ?? 'not said';
      }
      const says = (state === 'changed' ? stand?.says : undefined) ?? inherited?.says ?? entry.says;
      if (place === 'main' || (place === 'side' && stand?.gives)) {
        if (state === 'changed' || (state === 'kept' && inherited?.omittedBy)) current.set(entry.id, { says });
        if (state === 'left out') current.set(entry.id, { says, omittedBy: game });
      }
      groups.get(state)?.push({
        entry: entry.id, state, says,
        ...(what ? { what } : {}), ...(stand && place !== 'other' ? { stand } : {}),
      });
      counts[state]++;
    }
    return { game, counts, entries: [...groups.values()].flat() };
  });
}

export function holdsIn(entry: CanonEntry, game: string, index: number, partIndex: ReadonlyMap<string, number>, parts: Series['parts']): boolean {
  const since = partIndex.get(entry.since);
  const until = entry.until === undefined ? undefined : partIndex.get(entry.until);
  const source = partIndex.get(entry.from.game);
  return entry.from.game !== game && (source === undefined || parts[source].place !== 'other') && since !== undefined && since <= index
    && (entry.until === undefined || (until !== undefined && until >= index));
}
