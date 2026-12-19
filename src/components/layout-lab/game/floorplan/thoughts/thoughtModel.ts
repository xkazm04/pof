/**
 * The Floor Plan's pure reading of the owner's thoughts (`snap.thoughts`, `dispatch.ts` in `@pof-std/contracts`): what
 * a room works on, what waits for the owner's review, what is stuck, the words for a thought's state and part, and its
 * parts as a timeline. No React, no clock: ages are measured against the snapshot's `asOf` by the caller.
 */
import type { PartState, StatusSnapshot, Thought, ThoughtPart, ThoughtState } from '@pof-std/contracts';

/** Being worked by the agent right now: the room's "N working" badge. */
export const WORKING: ReadonlySet<ThoughtState> = new Set(['running', 'applying']);
/** Stopped and waiting on the owner for something other than a review. */
export const TROUBLE: ReadonlySet<ThoughtState> = new Set(['stuck', 'interrupted', 'failed']);
/** Resume picks these up again (the runner refuses the rest). */
export const RESUMABLE: ReadonlySet<ThoughtState> = new Set(['stuck', 'interrupted']);
/** Drawn in a room's "Working on" strip. */
const ON_STRIP: ReadonlySet<ThoughtState> = new Set(['running', 'applying', 'review', 'stuck', 'interrupted']);

export const STATE_WORD: Readonly<Record<ThoughtState, string>> = {
  running: 'Working', review: 'Waiting for you', stuck: 'Stuck', interrupted: 'Interrupted', applying: 'Merging',
  done: 'Done', failed: 'Failed', cancelled: 'Cancelled',
};

export const PART_WORD: Readonly<Record<PartState, string>> = {
  todo: 'Not started', running: 'Working', review: 'Waiting for you', approved: 'Approved', 'sent-back': 'Sent back', stuck: 'Stuck',
};

export const GATE_WORD = { review: 'you review', auto: 'runs without you' } as const;

export const thoughtsOf = (snap: StatusSnapshot): Thought[] => snap.thoughts ?? [];
export const thoughtsIn = (thoughts: readonly Thought[], room: string): Thought[] => thoughts.filter((t) => t.room === room);

export const workingOf = (thoughts: readonly Thought[]) => thoughts.filter((t) => WORKING.has(t.state));
export const toReviewOf = (thoughts: readonly Thought[]) => thoughts.filter((t) => t.state === 'review');
export const troubleOf = (thoughts: readonly Thought[]) => thoughts.filter((t) => TROUBLE.has(t.state));
export const stripOf = (thoughts: readonly Thought[]) => thoughts.filter((t) => ON_STRIP.has(t.state));

export function currentPart(t: Thought): ThoughtPart | undefined {
  return t.parts.find((p) => p.index === t.partIndex) ?? t.parts[t.partIndex];
}

/** "Part 2 of 3: Animations"; a part waiting for review says "Waiting for you: Animations". */
export function partWords(t: Thought): string {
  const p = currentPart(t);
  if (!p) return STATE_WORD[t.state];
  if (t.state === 'review') return `Waiting for you: ${p.title}`;
  const pos = t.parts.indexOf(p) + 1;
  return `Part ${pos} of ${t.parts.length}: ${p.title}`;
}

/** One line per thought, for a badge's hover text: "Sir Aldric (Part 2 of 3: Animations)". */
export function titleLines(thoughts: readonly Thought[]): string {
  return thoughts.map((t) => `${t.title} (${partWords(t)})`).join('\n');
}

/** What a stopped thought says: its reason, else its state in words. */
export function reasonOf(t: Thought): string {
  return t.reason ?? STATE_WORD[t.state];
}

export interface TimelineStep { part: ThoughtPart; n: number; gate: string; state: string; current: boolean }

/** The parts in order with their gate and state in words; the current one marked. */
export function timelineOf(t: Thought): TimelineStep[] {
  return [...t.parts].sort((a, b) => a.index - b.index).map((p, i) => ({
    part: p, n: i + 1, gate: GATE_WORD[p.gate], state: PART_WORD[p.state], current: p.index === t.partIndex,
  }));
}

/** The owner may review this part now: the thought waits for review on it. */
export function reviewable(t: Thought, p: ThoughtPart): boolean {
  return t.state === 'review' && p.index === t.partIndex && p.state === 'review';
}
