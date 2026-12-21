/**
 * The Stripboard's words (port of `app/lore.js` "words"). State words and hole glyphs come from the one state module
 * (`@/lib/floor/states`), lower-cased as the board writes them; what is left here is labelling of the lore
 * contract's own keys (facet names and their two-letter heads, act ids, character families, document statuses).
 */
import { LORE_FACET_WORD, LORE_GAP_KIND, LORE_TIMELINE_STATE } from '@/lib/floor/states';
import type { LoreFacetState, LoreTimelineState } from '@pof-std/contracts';

/** written / started / missing / unknown */
export const facetWord = (s: LoreFacetState): string => LORE_FACET_WORD[s].toLowerCase();
/** written / outlined / missing */
export const timelineWord = (s: LoreTimelineState): string => LORE_TIMELINE_STATE[s].word.toLowerCase();

export const HOLE_KINDS = Object.keys(LORE_GAP_KIND);
export const holeGlyph = (k: string): string => LORE_GAP_KIND[k]?.glyph ?? '?';
export const holeWord = (k: string): string => LORE_GAP_KIND[k]?.word ?? k;

/** Facet names (long) and the two-letter column heads, keyed by the contract's facet keys. */
export const FACET_LABEL: Readonly<Record<string, readonly [string, string]>> = {
  identity: ['Identity', 'Id'], backstory: ['Backstory', 'Bk'], motivation: ['Motivation', 'Mo'], voice: ['Voice', 'Vo'],
  relationships: ['Relationships', 'Re'], secret: ['Secret', 'Se'], appearances: ['Appearances', 'Ap'], look: ['Look', 'Lk'],
  description: ['Description', 'De'], history: ['History', 'Hi'], who: ['Who is there', 'Wh'], events: ['Events here', 'Ev'], map: ['Map', 'Ma'],
  goal: ['Goal', 'Go'], relations: ['Relations', 'Re'], setup: ['Setup', 'Su'], payoff: ['Payoff', 'Pa'], canon: ['Protected canon', 'Cn'],
  proposal: ['Proposal', 'Pr'], open: ['Open', 'Op'], conflict: ['Conflict', 'Cf'],
};
export const facetLong = (k: string): string => FACET_LABEL[k]?.[0] ?? k;
export const facetShort = (k: string): string => FACET_LABEL[k]?.[1] ?? k.slice(0, 2);

/** An act id as words: `[short for the band, long for the reader]`. Generic: ids are data, not copy. */
export function actLabel(act: string): readonly [string, string] {
  if (act === 'before') return ['Before', 'Before the game'];
  const n = /^act[-_ ]?(\d+)$/i.exec(act);
  if (n) return [`Act ${n[1]}`, `Act ${n[1]}`];
  const w = act.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
  return [w, w];
}

/** Character kind -> family (the builder's kinds); places pick `city` or `arenas`. */
const FAMILY_OF_KIND: Readonly<Record<string, string>> = {
  protagonist: 'souls', ghost: 'souls', antagonist: 'foes', boss: 'foes', 'mini-boss': 'foes', ally: 'allies', giver: 'allies',
  radio: 'allies', npc: 'allies', concept: 'allies', enemy: 'crowd', 'enemy-group': 'crowd', 'civilian-group': 'crowd',
};
export const familyOfKind = (kind: string): string => FAMILY_OF_KIND[kind] ?? 'allies';
export const FAMILY_ORDER = ['souls', 'foes', 'allies', 'crowd', 'city', 'arenas'] as const;
export const FAMILY_NAME: Readonly<Record<string, string>> = {
  souls: 'Protagonist and ghosts', foes: 'Antagonist, bosses, mini-bosses', allies: 'Allies, givers, voices, concepts',
  crowd: 'Enemies and crowds', city: 'City, districts and story places', arenas: 'Boss arenas and the finale',
};

/** Document statuses ranked: owner-approved outranks a draft outranks a proposal. */
export const DOC_RANK: Readonly<Record<string, number>> = {
  'owner-approved': 6, 'owner-cast': 5, 'owner-kept target': 4, 'owner: concept to keep': 4, design: 3, 'game data': 3, draft: 2, proposal: 1,
};

export const ORDER_BASIS: Readonly<Record<string, string>> = {
  explicit: 'order stated by the source', 'source-order': 'order of rows in the source', inferred: 'placed before the game by inference',
};

export const THREAD_FLAG_WORD: Readonly<Record<string, string>> = {
  protectedCanon: 'protected canon (no line may reveal it before the owner\u2019s beat)', proposal: 'proposal', open: 'open', conflict: 'conflict',
};

export const sentence = (t: string | undefined): string => {
  const s = String(t ?? '').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
};

/** Lower-cased, accent-free, single-spaced: the search key (the prototype's `Catalog.norm`). */
export const norm = (s: string): string =>
  String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
