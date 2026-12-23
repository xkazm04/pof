import type { GameDef } from './types';

/** The sample behind the Floor Plan's record pages: every catalog of records Poof stores, its own and the Diablo I reference rows. */
export const POF_GAME: GameDef = {
  id: 'pof',
  title: 'Pillars of Fortune',
  canonProfiles: ['pof', 'diablo1'],
  records: 'all',
  engine: { kind: 'ue5', root: null },
};
