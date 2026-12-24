/**
 * Poof counts the lore itself: every tally of `counts` and each character's and place's `score` is worked out from the
 * rows, on a write and on a read of a document stored before that. What an agent sent in their place is not used, so
 * the plan's tile, the room and the history line can not disagree.
 */
import {
  LORE_CHARACTER_FACETS, LORE_FACTION_FACETS, LORE_PLACE_FACETS,
  type Lore, type LoreFacet, type LoreFacetState, type LoreWrite,
} from '@pof-std/contracts';

type Score = Record<LoreFacetState, number>;
type Facets = Readonly<Record<string, LoreFacet>>;

const noScore = (): Score => ({ done: 0, partial: 0, missing: 0, unknown: 0 });

export function scoreOf(facets: Facets): Score {
  const s = noScore();
  for (const f of Object.values(facets)) s[f.state] += 1;
  return s;
}

function facetTally(rows: readonly { facets: Facets }[], keys: readonly string[]) {
  const all = noScore();
  const perFacet: Record<string, Score> = Object.fromEntries(keys.map((k) => [k, noScore()]));
  for (const r of rows) for (const k of keys) {
    const state = r.facets[k].state;
    all[state] += 1;
    perFacet[k][state] += 1;
  }
  return { cells: rows.length * keys.length, all, perFacet };
}

function tally<T>(rows: readonly T[], key: (row: T) => string): Record<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(key(r), (out.get(key(r)) ?? 0) + 1);
  return Object.fromEntries(out);
}

/** The document with its figures worked out from its rows. */
export function countLore(lore: LoreWrite | Lore): Lore {
  const characters = lore.characters.map((c) => ({ ...c, score: scoreOf(c.facets) }));
  const places = lore.places.map((p) => ({ ...p, score: scoreOf(p.facets) }));
  const { timeline, factions, threads, gaps } = lore;
  const acts = [...new Set(timeline.map((e) => e.act))];
  const listed = (rows: readonly { l1?: unknown }[]) => {
    const inL1 = rows.filter((r) => r.l1).length;
    return { total: rows.length, inL1, documentOnly: rows.length - inL1 };
  };
  return {
    ...lore,
    facetKeys: lore.facetKeys ?? { characters: [...LORE_CHARACTER_FACETS], places: [...LORE_PLACE_FACETS], factions: [...LORE_FACTION_FACETS] },
    characters, places,
    counts: {
      characters: {
        ...listed(characters), byKind: tally(characters, (c) => c.kind),
        facets: facetTally(characters, LORE_CHARACTER_FACETS), l1Facets: facetTally(characters.filter((c) => c.l1), LORE_CHARACTER_FACETS),
      },
      places: { ...listed(places), facets: facetTally(places, LORE_PLACE_FACETS) },
      timeline: {
        total: timeline.length, byState: tally(timeline, (e) => e.state),
        byAct: Object.fromEntries(acts.map((a) => [a, tally(timeline.filter((e) => e.act === a), (e) => e.state)])),
        byOrderBasis: tally(timeline, (e) => e.orderBasis), excludedStatusBeats: lore.excludedStatusBeats?.length ?? 0,
      },
      factions: { total: factions.length, facets: facetTally(factions, LORE_FACTION_FACETS) },
      threads: { total: threads.length, byPayoffState: tally(threads, (t) => t.payoffState) },
      gaps: { total: gaps.length, byKind: tally(gaps, (g) => g.kind) },
    },
  };
}
