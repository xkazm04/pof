/**
 * The Floor Plan's one state module (port WP0): every honesty, coverage, decision, operation and casting state, its
 * glyph, its word and the token role that colours it. Honest states are the product, so no surface keeps its own map
 * (the prototype had eight glyph maps and two normalisers that disagreed, Q0 D03-D07).
 *
 * Rules every surface keeps: a state is never shown by colour alone (glyph + word + role); `unknown` is not `missing`
 * (never counted, coloured or filtered as a gap); an unmeasured area shows no number, bar or percent.
 *
 * Normaliser decision (Q0 D05: `catalog.js:11` folded `proposed` into `partial`, `story.js:115` kept it): ONE rule,
 * `normalizeState`, keeps `proposed` as its own state, because a proposal is a draft that nothing has built yet and
 * the owner's honesty rules name it separately (proposed edges are drawn dashed, a proposal is not an answer). For
 * counting, `isGap` treats `proposed` as incomplete, exactly as the Punchcard's old fold did, so no count changes;
 * only the label stops lying. `planned` is the same fact in other words and normalises to `proposed`.
 *
 * `reported` (owner, 2026-12-23): finished by its writer's word, and not proven. A claim never looks like proof and
 * finished work never looks half done, so it is neither `done` nor `partial`. ONE counting rule, kept by every surface:
 * it is never counted as done, it is never a gap (`isGap`), and when there is any it is its own number
 * (`reportedCount`) and its own piece of a bar. A whole is finished when each part is done or reported (`finished`),
 * and reads reported when any of them is.
 */
import type { AreaState } from '@pof-std/contracts';
import { AREA_STATES } from '@pof-std/contracts/plain';

/** A token name (layer 1 or layer 2) that colours the state's text or mark; see `components/floor/tokens`. */
export type TokenRole = string;

export interface StateLook {
  glyph: string;
  word: string;
  /** Shorter word for tight spaces (room tiles, chips). */
  short?: string;
  role: TokenRole;
}

/* ------------------------------------------------------------ L0 area honesty */

export { AREA_STATES, type AreaState };

export const AREA_STATE: Readonly<Record<AreaState, StateLook & { meaning: string }>> = {
  measured: { glyph: '\u25CF', word: 'Measured', short: 'Measured', role: 'ink', meaning: 'a real count or measurement exists' },
  partial: { glyph: '\u25D0', word: 'Partial', short: 'Partial', role: 'partial-ink', meaning: 'something real exists, but not what the name promises' },
  'decision-only': { glyph: '\u25C7', word: 'Decided, not counted', short: 'Decided only', role: 'st-decided-ink', meaning: 'design decisions exist, nothing is counted yet' },
  'no-source': { glyph: '?', word: 'No source yet', short: 'No source', role: 'ink-2', meaning: 'nothing measures it yet' },
  'not-in-genre': { glyph: '\u2205', word: 'Not in this genre', short: 'Not in genre', role: 'ink-2', meaning: 'deliberately absent for this kind of game' },
  proposed: { glyph: '+', word: 'Proposed area', short: 'Proposed', role: 'wing', meaning: 'an area nobody has started; no number' },
};

/** True when the area may show a number, a bar or a percent (SCHEMA.md honesty rule 1). */
export function isAreaMeasured(s: AreaState): boolean {
  return s === 'measured' || s === 'partial';
}

/** Not a state: a derived flag on an area with a blocker that needs the owner. */
export const NEEDS_YOU: StateLook = { glyph: '!', word: 'Needs you', role: 'signal-attn-ink' };

/* ------------------------------------------------------------ coverage (L1 facets, L2 stages, Find) */

export const COVERAGE_STATES = ['done', 'reported', 'partial', 'missing', 'unknown', 'n/a', 'proposed'] as const;
export type CoverageState = (typeof COVERAGE_STATES)[number];

export const COVERAGE_STATE: Readonly<Record<CoverageState, StateLook & { meaning: string }>> = {
  done: { glyph: '\u2713', word: 'Done', role: 'signal-ok', meaning: 'measured complete' },
  reported: { glyph: '\u201C', word: 'Reported done', short: 'Reported', role: 'ink-2', meaning: 'finished by its writer\u2019s word, and not proven' },
  partial: { glyph: '\u25D0', word: 'Partial', role: 'partial-ink', meaning: 'measured, started but not complete (or produced and condemned by a judge)' },
  missing: { glyph: '\u25CB', word: 'Missing', role: 'signal-bad-ink', meaning: 'measured absent: the source says it does not exist yet' },
  unknown: { glyph: '?', word: 'Unknown', role: 'ink-3', meaning: 'no source measures it; never read as missing' },
  'n/a': { glyph: '\u2013', word: 'N/A', role: 'ink-3', meaning: 'does not apply to this row' },
  proposed: { glyph: '\u25C7', word: 'Proposed', role: 'st-decided-ink', meaning: 'written in a plan, not built' },
};

/** Every source word the staged data and the status snapshot use, mapped onto a coverage state. */
const COVERAGE_ALIAS: Readonly<Record<string, CoverageState>> = {
  pass: 'done', meets: 'done', confirmed: 'done', locked: 'done', evidenced: 'done', written: 'done',
  todo: 'missing', misses: 'missing', fail: 'missing', blocked: 'missing', open: 'missing', none: 'missing',
  deferred: 'partial', asked: 'partial', started: 'partial', outlined: 'partial', temp: 'partial', pending: 'partial',
  na: 'n/a', planned: 'proposed', proposal: 'proposed',
};

/** The one normaliser: any state word -> a coverage state. An unrecognised word is `unknown`, never a gap. */
export function normalizeState(raw: string | undefined): CoverageState {
  if (raw === undefined) return 'unknown';
  const s = raw.trim().toLowerCase();
  if ((COVERAGE_STATES as readonly string[]).includes(s)) return s as CoverageState;
  return COVERAGE_ALIAS[s] ?? 'unknown';
}

/** A measured gap: what a "show incomplete" filter keeps. `unknown` and `n/a` never are (SCHEMA-L1 rule 2). */
export function isGap(s: CoverageState): boolean {
  return s === 'missing' || s === 'partial' || s === 'proposed';
}

/** The words of the count of reported work, wherever one is shown; nothing when there is none. */
export const reportedCount = (n: number): string => (n ? `${n.toLocaleString('en-US')} reported done` : '');

/** When each of these is finished: Done, or Reported done when any of them is a writer's word only. Else undefined. */
export function finished(states: readonly string[]): 'done' | 'reported' | undefined {
  if (!states.length || !states.every((s) => s === 'done' || s === 'reported')) return undefined;
  return states.includes('reported') ? 'reported' : 'done';
}

/** Roll several cells up into one (an owner facet over its steps; the prototype's `catalog.js` rollup). */
export function rollupCoverage(states: readonly CoverageState[]): CoverageState {
  const measured = states.filter((s) => s !== 'n/a' && s !== 'unknown');
  const unsure = states.includes('unknown');
  if (measured.length === 0) return unsure ? 'unknown' : 'n/a';
  if (measured.every((s) => s === 'missing')) return 'missing';
  if (measured.some(isGap)) return 'partial';
  return unsure ? 'unknown' : finished(measured) ?? 'done';
}

/** Item steps on an L0 room (inventories, per-act beats). */
export const STEP_STATES = ['done', 'partial', 'todo'] as const;
export type StepState = (typeof STEP_STATES)[number];
export const STEP_STATE: Readonly<Record<StepState, StateLook>> = {
  done: { glyph: '\u2713', word: 'Done', role: 'signal-ok' },
  partial: { glyph: '\u25D0', word: 'Partial', role: 'partial-ink' },
  todo: { glyph: '\u25CB', word: 'To do', role: 'ink-3' },
};

/* ------------------------------------------------------------ lore */

/** Lore facets read as writing, not as building. */
export const LORE_FACET_WORD: Readonly<Record<'done' | 'partial' | 'missing' | 'unknown', string>> = {
  done: 'Written', partial: 'Started', missing: 'Missing', unknown: 'Unknown',
};
export const LORE_TIMELINE_STATE: Readonly<Record<'written' | 'outlined' | 'missing', StateLook>> = {
  written: { glyph: '\u25CF', word: 'Written', role: 'ink' },
  outlined: { glyph: '\u25D0', word: 'Outlined', role: 'partial-ink' },
  missing: { glyph: '\u25CB', word: 'Missing', role: 'signal-bad-ink' },
};
export const LORE_GAP_KIND: Readonly<Record<string, StateLook>> = {
  'open-decision': { glyph: '\u25C6', word: 'Open decision', role: 'signal-attn-ink' },
  'measured-missing': { glyph: '\u00D7', word: 'Measured missing', role: 'signal-bad-ink' },
  conflict: { glyph: '\u2260', word: 'Conflict', role: 'signal-bad-ink' },
  unwritten: { glyph: '\u25CB', word: 'Unwritten', role: 'ink-2' },
  stale: { glyph: '\u21BA', word: 'Stale', role: 'ink-2' },
  unapproved: { glyph: 'P', word: 'Not approved', role: 'ink-2' },
  unmeasured: { glyph: '?', word: 'Unmeasured', role: 'ink-3' },
};

/* ------------------------------------------------------------ the Hall */

export const DECISION_STATES = ['open', 'asked', 'proposed', 'confirmed', 'locked', 'evidenced', 'blocked', 'na'] as const;
export type DecisionState = (typeof DECISION_STATES)[number];
/** The words are the Hall's own (`DECISION_STATE_LABELS` of the contracts), so a mark and the legend that explains it agree. */
export const DECISION_STATE: Readonly<Record<DecisionState, StateLook>> = {
  open: { glyph: '\u25CB', word: 'Not started', role: 'ink-3' },
  asked: { glyph: '?', word: 'Asked now', role: 'signal-attn-ink' },
  proposed: { glyph: '\u25C7', word: 'Proposed', role: 'st-decided-ink' },
  confirmed: { glyph: '\u2713', word: 'Confirmed', role: 'signal-ok' },
  locked: { glyph: '\u25A0', word: 'Locked', role: 'signal-ok' },
  evidenced: { glyph: '\u2713', word: 'Proven', role: 'signal-ok' },
  blocked: { glyph: '\u00D7', word: 'Blocked', role: 'signal-bad-ink' },
  na: { glyph: '\u2013', word: 'Not needed', role: 'ink-3' },
};
const SETTLED: ReadonlySet<DecisionState> = new Set(['confirmed', 'locked', 'evidenced', 'na']);
/** Settled decisions leave the queue; the rest are pending (SCHEMA-HALL). */
export function isSettled(s: DecisionState): boolean {
  return SETTLED.has(s);
}

export const OPERATION_KINDS = ['ask', 'problem', 'inbox', 'failing-gate', 'agent-request', 'work-run', 'thought-recipe', 'handoff', 'council-run'] as const;
export type OperationKind = (typeof OPERATION_KINDS)[number];
/** Every operation kind has a word; `handoff` had none in the prototype (Q0 S13). */
export const OPERATION_KIND: Readonly<Record<OperationKind, StateLook>> = {
  ask: { glyph: '\u2260', word: 'Conflict', role: 'signal-attn-ink' },
  problem: { glyph: '!', word: 'Problem', role: 'signal-bad-ink' },
  inbox: { glyph: '\u2192', word: 'Sent to the agent', role: 'ink-2' },
  'failing-gate': { glyph: '\u00D7', word: 'Failed check', role: 'signal-bad-ink' },
  'agent-request': { glyph: '\u2192', word: 'Agent request', role: 'ink-2' },
  'work-run': { glyph: '\u25B6', word: 'Work run', role: 'ink-2' },
  'thought-recipe': { glyph: '\u25C7', word: 'Thought', role: 'ink-2' },
  handoff: { glyph: '\u21C4', word: 'Hand-off', role: 'ink-2' },
  'council-run': { glyph: '\u2234', word: 'Council run', role: 'ink-2' },
};

export const CASTING_STATES = ['picked', 'temp', 'open'] as const;
export type CastingState = (typeof CASTING_STATES)[number];
export const CASTING_STATE: Readonly<Record<CastingState, StateLook>> = {
  picked: { glyph: '\u2713', word: 'Cast', role: 'signal-ok' },
  temp: { glyph: 'T', word: 'TEMP', role: 'partial-ink' },
  open: { glyph: '\u25CB', word: 'Open', role: 'ink-3' },
};
/** `replaced`: it won its round, and another voice was cast for the character since. */
export const CANDIDATE_VERDICTS = ['cast', 'iterate', 'decline', 'replaced'] as const;
export const VARIANT_VERDICTS = ['keep', 'drop', 'none'] as const;
export const VARIANT_VERDICT: Readonly<Record<(typeof VARIANT_VERDICTS)[number], StateLook>> = {
  keep: { glyph: '\u2713', word: 'Kept', role: 'signal-ok' },
  drop: { glyph: '\u00D7', word: 'Dropped', role: 'ink-3' },
  none: { glyph: '\u00B7', word: 'No verdict', role: 'ink-3' },
};

/* ------------------------------------------------------------ economy and quest maps */

export const ECONOMY_KINDS = ['decision', 'currency', 'source', 'sink', 'converter', 'flow'] as const;
export type EconomyKind = (typeof ECONOMY_KINDS)[number];
export const ECONOMY_KIND: Readonly<Record<EconomyKind, StateLook>> = {
  decision: { glyph: '\u25C7', word: 'Decision', role: 'st-decided-ink' },
  currency: { glyph: '\u00A4', word: 'Currency', role: 'ink' },
  source: { glyph: '+', word: 'Source', role: 'signal-ok' },
  sink: { glyph: '\u2212', word: 'Sink', role: 'signal-bad-ink' },
  converter: { glyph: '\u21C4', word: 'Converter', role: 'ink-2' },
  flow: { glyph: '\u2192', word: 'Flow', role: 'ink-2' },
};

export const EDGE_TYPES = ['requires', 'unlocks', 'branch', 'parallel'] as const;
export type EdgeType = (typeof EDGE_TYPES)[number];
/** `proposed` is a flag on an edge, not a type: drawn dashed, with the plan named. */
export const EDGE_TYPE: Readonly<Record<EdgeType, StateLook>> = {
  requires: { glyph: '\u2192', word: 'Requires', role: 'ink-2' },
  unlocks: { glyph: '\u21D2', word: 'Unlocks', role: 'ink-2' },
  branch: { glyph: '\u2442', word: 'Branch', role: 'ink-2' },
  parallel: { glyph: '\u2225', word: 'Parallel', role: 'ink-2' },
};
