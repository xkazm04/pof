/**
 * Provenance the Floor Plan prints beside a decision (descope plan B4, ported from the lab's ProvenanceStrip): who
 * picked the answer, whether a check still speaks for the decision as it reads now, and the order of the decision
 * ladder for its legend. Pure: no database, no React, so the Hall and the decision page share one reading.
 */
import { DECISION_STATE_LABELS } from '@pof-std/contracts';
import type { DecisionState } from './states';

/* ------------------------------------------------------------ who picked */

/** `you` the owner; `agent` a tool that wrote it; `person` someone else by name; `unrecorded` nothing stored. */
export type PickerKind = 'you' | 'agent' | 'person' | 'unrecorded';
export interface Picker { kind: PickerKind; /** The agent's tool or the person's name, when one is stored. */ name?: string }

const YOU = new Set(['you', 'owner', 'ui']);
/** Stored agent names, lower-cased, to the name the stamp prints (`undefined` = an agent with no tool named). */
const AGENTS: Readonly<Record<string, string | undefined>> = {
  agent: undefined, cc: 'Claude Code', 'claude code': 'Claude Code', claude: 'Claude', codex: 'Codex', gemini: 'Gemini', cursor: 'Cursor',
};

/** Reads a stored `decided_by` (`you`, `Claude Code`, a person's name, or nothing). */
export function pickerOf(who: string | null | undefined): Picker {
  const raw = who?.trim();
  if (!raw) return { kind: 'unrecorded' };
  const key = raw.toLowerCase();
  if (YOU.has(key)) return { kind: 'you' };
  if (key in AGENTS) return AGENTS[key] ? { kind: 'agent', name: AGENTS[key] } : { kind: 'agent' };
  return { kind: 'person', name: raw };
}

/** Glyph and word per picker; never colour alone (the token role only tints the glyph). */
export const PICKER: Readonly<Record<PickerKind, { glyph: string; word: string; role: string }>> = {
  you: { glyph: '\u25CF', word: 'You picked', role: 'signal-ok' },
  // The stored name is who WROTE the line; an agent often records the owner's own choice, so it never claims the pick.
  agent: { glyph: '\u25C6', word: 'Recorded by agent', role: 'st-decided-ink' },
  person: { glyph: '\u25CF', word: 'Picked by', role: 'ink-2' },
  unrecorded: { glyph: '?', word: 'Picker not recorded', role: 'ink-3' },
};

/** The stamp's words: `You picked`, `Recorded by agent · Claude Code`, `Picked by Ana`, `Picker not recorded`. */
export function pickerWords(p: Picker): string {
  const w = PICKER[p.kind].word;
  if (!p.name) return w;
  return p.kind === 'agent' ? `${w} \u00B7 ${p.name}` : `${w} ${p.name}`;
}

/* ------------------------------------------------------------ stale checks */

/** History kinds that can carry new wording for a decision (`to` is the new text). */
const WORDING_KINDS = new Set(['decision-proposed', 'decision-changed', 'decision-confirmed', 'decision-locked']);

export interface HistoryMark { at: string; kind: string; to?: string | null }

/**
 * When the decision's wording last changed, read off its append-only history: a draft, a changed answer, or a confirm
 * or lock whose text differs from the wording before it (confirming a draft as written changes nothing). Marking it
 * not needed is a change too. `undefined` when the history holds no such line.
 */
export function wordingChangedAt(history: readonly HistoryMark[]): string | undefined {
  let last: string | undefined;
  let at: string | undefined;
  for (const h of [...history].filter((x) => Number.isFinite(Date.parse(x.at))).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (h.kind === 'decision-na') { last = undefined; at = h.at; continue; }
    if (!WORDING_KINDS.has(h.kind) || !h.to || h.to === last) continue;
    last = h.to;
    at = h.at;
  }
  return at;
}

/** A check is stale when the decision's wording changed after it ran: it proved an earlier version. Unknown dates are never stale. */
export function isStaleCheck(checkedAt: string | undefined, changedAt: string | undefined): boolean {
  const c = checkedAt ? Date.parse(checkedAt) : NaN;
  const w = changedAt ? Date.parse(changedAt) : NaN;
  return Number.isFinite(c) && Number.isFinite(w) && c < w;
}

/* ------------------------------------------------------------ the decision ladder */

/** Up the ladder = closer to settled and proven. */
export const DECISION_LADDER: readonly DecisionState[] = ['open', 'asked', 'proposed', 'confirmed', 'locked', 'evidenced'];
/** States that are not rungs: a block is not progress, and "not needed" is settled without climbing. */
export const OFF_LADDER: readonly DecisionState[] = ['blocked', 'na'];

const LABELS = new Map<string, { label: string; meaning: string }>(DECISION_STATE_LABELS.map((s) => [s.id, { label: s.label, meaning: s.meaning }]));
/** The Hall's own word and one-line meaning for a state (the stored labels, so the legend matches the Hall). */
export const decisionStateWords = (s: DecisionState): { label: string; meaning: string } => LABELS.get(s) ?? { label: s, meaning: '' };
