/**
 * CANON PROFILES - whose world a record was made for, by id. A `GameDef` lists the profiles it owns and a stored record
 * names the one it was made under. Ids are minted and never renamed; titles are for people.
 *
 * What a profile SAYS (its rules, its art style) belongs to the catalogs: `lib/catalog/canon/profiles.ts`.
 */
export const DEFAULT_CANON_PROFILE = 'pof';

export const CANON_PROFILES: Readonly<Record<string, { id: string; title: string }>> = {
  pof: { id: 'pof', title: 'Pillars of Fortune (own game)' },
  diablo1: { id: 'diablo1', title: 'Diablo I (1996) — reference replication' },
  gtai: { id: 'gtai', title: 'GTAI: Uprising' },
};
