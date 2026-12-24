/**
 * What the heading of every record says first: the state, how many steps are done, and the
 * next open step with its reason. Pure; `RecordHead` draws it. Facts come from the record's own steps or stages, the
 * same list the page shows below, so the heading and the list cannot disagree.
 */
import type { ReactNode } from 'react';
import type { RuleStep, RuleVerdict } from '@/lib/floor/model/l2/rules';
import type { JsonValue, Stage } from '@/lib/floor/types';
import type { OpenFile } from '@/lib/floor/model/shared';
import { isGap, normalizeState, reportedCount, rollupCoverage } from '@/lib/floor/states';
import { reviewSaid, reviewSentence } from '@/lib/floor/read/reviewWords';
import { checklistOf } from './facets';
import { stageName } from './media';

export interface HeadStatus {
  /** Drawn instead of the state's own glyph and word, for a record whose state is not a production state (a decision). */
  mark?: ReactNode;
  /** Any state word the normaliser knows (`done`, `partial`, `missing`, `unknown`, `n/a`). */
  state: string;
  /** Leave both out for a record nothing counts steps for. */
  done?: number;
  of?: number;
  /** Steps reported done: not in `done`, said beside it. */
  reported?: number;
  /** Steps that do not apply to this record; said beside the count. */
  notNeeded?: number;
  /** Pieces of work from before (or beside) today's steps: not in the count, said beside it. */
  older?: number;
  /** The first open step and why it is open, in plain words. No next step known: leave it out. */
  next?: { name: string; why?: string };
  /** One sentence for a state no step explains (what is unknown, why it is partial). Shown when there is no `next`. */
  why?: string;
}

/** One production step as `Production` draws it. A `RuleStep` is one; other kinds map their own lists onto it. */
export interface ProductionStep {
  name: string;
  state: string;
  /** Why it stands there, in plain words. A partial step always needs one. */
  reason?: string;
  verdict?: RuleVerdict;
  /** The file that shows it is done. */
  open?: OpenFile;
  /** Older work that is not one of today's steps: shown, not counted. */
  extra?: boolean;
}

const GOOD = /^(?:Passed|Its test passed|A picture was generated and chosen)/;
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** Why a step stands where it does, its review included. */
export function stepWhy(x: ProductionStep): string | undefined {
  if (normalizeState(x.state) === 'missing') return x.reason?.replace(/^Not started\. This step decides /, 'Decides ');
  if (!x.verdict) return x.reason ?? (normalizeState(x.state) === 'partial' ? 'Started. What is still open is not recorded.' : undefined);
  const said = reviewSentence(x.verdict);
  if (!x.reason) return said;
  return !x.verdict.passed && GOOD.test(x.reason) ? `${x.reason.replace(/\.$/, '')}, but ${reviewSaid(x.verdict)}.` : `${x.reason} ${said}`;
}

/** The heading's status from a list of production steps. */
export function stepsStatus(steps: readonly ProductionStep[], state?: string): HeadStatus {
  const own = steps.filter((x) => !x.extra);
  const states = own.map((x) => normalizeState(x.state));
  const at = states.findIndex(isGap);
  const open = own[at];
  const na = states.filter((x) => x === 'n/a').length;
  const older = steps.length - own.length;
  const said = states.filter((x) => x === 'reported').length;
  // The room's row counts older work as begun, so the heading does too: older work alone is a start, not nothing.
  const rolled = rollupCoverage(states);
  const all = rolled === 'missing' && steps.some((x) => x.extra && normalizeState(x.state) !== 'missing') ? 'partial' : rolled;
  return {
    state: state ?? all, done: states.filter((x) => x === 'done').length, of: own.length - na, ...(said ? { reported: said } : {}), ...(na ? { notNeeded: na } : {}), ...(older ? { older } : {}),
    ...(open ? { next: { name: open.name, why: open.verdict?.passed === false ? reviewSentence(open.verdict) : stepWhy(open) } } : unsure(own.filter((_, i) => states[i] === 'unknown').map((x) => x.name))),
  };
}

const list = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const unsure = (names: readonly string[]): { why?: string } =>
  names.length ? { why: `Nothing records whether ${list(names.map(lower))} ${names.length > 1 ? 'are' : 'is'} made.` } : {};

/** ... and from the stages of a Proof Sheet (a record whose production has no list of steps). */
export function stagesStatus(stages: readonly Stage[], kind: string): HeadStatus {
  return stepsStatus(stages.map((t) => {
    const checks = checklistOf(t);
    const open = checks.filter((c) => isGap(normalizeState(c.state))).map((c) => c.label);
    const reason = open.length ? `Still open: ${list(open.slice(0, 3))}${open.length > 3 ? ` and ${open.length - 3} more` : ''}.` : t.note ?? t.stateNote;
    return { name: stageName(t, kind), state: t.state, ...(reason ? { reason } : {}) };
  }));
}

/** A record's `steps` field (records whose pipeline has none, and older records, have no such field). */
export function stepsOf(v: JsonValue | undefined): RuleStep[] {
  return Array.isArray(v) ? v.filter((x) => !!x && typeof x === 'object' && !Array.isArray(x) && typeof x.name === 'string' && typeof x.reason === 'string') as RuleStep[] : [];
}

/** "4 of 11 steps done, 1 not needed"; nothing for a record without steps. */
export function countWords(x: HeadStatus): string | undefined {
  if (x.done === undefined || !x.of) return undefined;
  return [
    `${x.done} of ${x.of} steps done`, reportedCount(x.reported ?? 0), x.notNeeded ? `${x.notNeeded} not needed` : '',
    x.older ? `${x.older} older ${x.older === 1 ? 'one' : 'ones'} not counted` : '',
  ].filter(Boolean).join(', ');
}
