/**
 * Find's index and search, in one place for callers and tests: `indexGame` reads a game's models into documents,
 * `findAll` (`groups.ts`) searches one or more games. The page builds the same index a slice at a time (`loader.ts`).
 */
import type { FloorHall, FloorL0, FloorL1, FloorL2Index, FloorLore } from '@/lib/floor/types';
import { areaDocs, hallDocs, headOf, loreDocs, placeDocs, roomDocs, type Places } from './docs';
import { GameIndex } from './engine';
import { buildDocket } from '../hall/docket';

export type { FindDoc, FindKind } from './docs';
export { GameIndex } from './engine';

export interface GameModels {
  gameId: string;
  l0: FloorL0;
  l1?: readonly FloorL1[];
  l2Index?: FloorL2Index;
  lore?: FloorLore | null;
  places?: Places;
  hall?: FloorHall;
}

/** The steps that fill an index, one record per step: a caller may stop between any two of them. */
export function* fill(ix: GameIndex, m: Omit<GameModels, 'gameId'>): Generator<void> {
  const h = headOf(ix.gameId, m.l0);
  for (const c of m.l1 ?? []) yield* roomDocs(h, c, m.l2Index ?? {}, ix.add);
  if (m.places) placeDocs(h, m.places, ix.add);
  if (m.lore) yield* loreDocs(h, m.lore, ix.add);
  if (m.hall) yield* hallDocs(h, m.hall, new Set(buildDocket(m.hall, m.l0).entries.filter((e) => e.waiting).map((e) => e.id)), ix.add);
}

export function indexGame(m: GameModels): GameIndex {
  const ix = new GameIndex(m.gameId);
  areaDocs(headOf(m.gameId, m.l0), m.l0, ix.add);
  const steps = fill(ix, m);
  while (!steps.next().done);
  return ix;
}
