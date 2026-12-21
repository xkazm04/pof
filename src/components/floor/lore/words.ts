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

/** What each kind of hole asks of a person, in words. */
const HOLE_ASK: Readonly<Record<string, string>> = {
  'open-decision': 'needs your decision', 'measured-missing': 'stated as missing', conflict: 'two documents disagree', unwritten: 'to write',
  stale: 'a document is out of date', unapproved: 'waits for your approval', unmeasured: 'no document covers it',
};
export const holeAsk = (k: string): string => HOLE_ASK[k] ?? holeWord(k).toLowerCase();

/** Facet names (long) and the two-letter column heads, keyed by the contract's facet keys. */
export const FACET_LABEL: Readonly<Record<string, readonly [string, string]>> = {
  identity: ['Identity', 'Id'], backstory: ['Backstory', 'Bk'], motivation: ['Motivation', 'Mo'], voice: ['Voice', 'Vo'],
  relationships: ['Relationships', 'Re'], secret: ['Secret', 'Se'], appearances: ['Appearances', 'Ap'], look: ['Look', 'Lk'],
  description: ['Description', 'De'], history: ['History', 'Hi'], who: ['Who is there', 'Wh'], events: ['Events here', 'Ev'], map: ['Map', 'Ma'],
  goal: ['Goal', 'Go'], relations: ['Relations', 'Re'], setup: ['Setup', 'Su'], payoff: ['Payoff', 'Pa'], canon: ['Kept secret', 'Sc'],
  proposal: ['Proposal', 'Pr'], open: ['Open question', 'Op'], conflict: ['Conflict', 'Cf'],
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
/** A place's family: a boss arena or the finale, or the city. */
export const placeFamily = (p: { l1?: { node: string }; relatedL1?: string; kind: string }): string =>
  (p.l1?.node === 'boss-arenas' || /^boss-arenas/.test(p.relatedL1 ?? '') || /finale/.test(p.kind) ? 'arenas' : 'city');
export const FAMILY_ORDER = ['souls', 'foes', 'allies', 'crowd', 'city', 'arenas'] as const;
export const FAMILY_NAME: Readonly<Record<string, string>> = {
  souls: 'Protagonist and ghosts', foes: 'Antagonist, bosses, mini-bosses', allies: 'Allies, givers, voices, concepts',
  crowd: 'Enemies and crowds', city: 'City, districts and story places', arenas: 'Boss arenas and the finale',
};

/** Document statuses ranked: owner-approved outranks a draft outranks a proposal. */
export const DOC_RANK: Readonly<Record<string, number>> = {
  'owner-approved': 6, 'owner-cast': 5, 'owner-kept target': 4, 'owner: concept to keep': 4, design: 3, 'game data': 3, draft: 2, proposal: 1,
};

/** The same three, after a count of events (the Sources sheet). */
export const ORDER_COUNT: Readonly<Record<string, string>> = {
  explicit: 'where a document states it', 'source-order': 'in the order their document lists them', inferred: 'placed by inference',
};
export const ORDER_BASIS: Readonly<Record<string, string>> = {
  explicit: 'a document states it', 'source-order': 'the order the document lists it in', inferred: 'inferred, since no document states it',
};

export const THREAD_FLAG_WORD: Readonly<Record<string, string>> = {
  protectedCanon: 'Secret: no line may give it away before you allow it', proposal: 'Only proposed so far', open: 'Still an open question', conflict: 'Two documents disagree',
};

/** What a row still needs, in one sentence, from its own cells: a missing one first, then a started one, then one nobody covers. */
export function nextCell(r: { keys: readonly string[]; f: Readonly<Record<string, { state?: LoreFacetState }>> }): string {
  const find = (st: LoreFacetState) => r.keys.find((k) => r.f[k]?.state === st);
  const miss = find('missing'), part = find('partial'), unk = find('unknown');
  if (miss) return `Next: ${facetLong(miss)}, which a document says is missing`;
  if (part) return `Next: ${facetLong(part)}, started but not finished`;
  return unk ? `No document covers ${facetLong(unk)}` : 'Everything about it is written';
}

export const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
export const sentence = (t: string | undefined): string => {
  const s = String(t ?? '').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
};

/** Lower-cased, accent-free, single-spaced: the search key (the prototype's `Catalog.norm`). */
export const norm = (s: string): string =>
  String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
