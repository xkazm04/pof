/**
 * The order of what to do next, written once. Each rule reads the same facts and returns its lines; `NEXT_RULES` is the
 * order: the owner's answers, what is broken, what is decided and not built, what is planned, what waits for the owner,
 * what is still to be drafted. Every line says who must act and names the call. No engine, genre or kind of game is
 * assumed.
 */

import { repairCall } from './repair.js';

type Rec = Record<string, unknown>;
/** Mirrors `THOUGHT_ENDED` in `dispatch.ts`: a thought in one of these states is finished. */
export const THOUGHT_ENDED = ['done', 'failed', 'cancelled'] as const;
const isObj = (v: unknown): v is Rec => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export interface TurnFacts {
  gameId: string;
  snap: Rec;
  /** How many inbox items wait, or why they could not be read; `clicks` are the raw pending clicks. */
  owner: { count: number; unread?: string; clicks?: Rec[] };
}

/**
 * What the owner has already answered and the agent has not settled: it is not asked of them again. From the pending
 * clicks; without them (the inbox could not be read), from the snapshot's own summary of the inbox.
 */
function answered(f: TurnFacts): { decisions: Set<string>; problems: Set<string>; thoughts: Set<string> } {
  const inbox = isObj(f.snap.inbox) ? f.snap.inbox : {};
  // A recheck or a review is an answer about a check, not about the decision.
  const clicks = (f.owner.clicks ?? []).filter((c) => c.kind !== 'recheck' && c.kind !== 'reviewed');
  const has = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
  return {
    decisions: new Set([...clicks.filter((c) => !c.problemId).map((c) => c.dimension), ...(f.owner.clicks ? [] : arr(inbox.pendingDimensions))].filter(has)),
    problems: new Set([...clicks.map((c) => c.problemId), ...(f.owner.clicks ? [] : arr(inbox.pendingProblems))].filter(has)),
    thoughts: new Set(clicks.map((c) => (isObj(c.payload) ? c.payload.thoughtId : undefined)).filter(has)),
  };
}

/** The most lines one rule gives before it counts the rest and says how to read them. */
export const NEXT_PER_RULE = 5;
const IDS_SHOWN = 6;

export const cut = (v: unknown, max: number): string => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

/** Every decision of the snapshot as `[id, view]`, in display order. */
export const decisionsOf = (snap: Rec): [string, Rec][] =>
  Object.entries(isObj(snap.dimensions) ? snap.dimensions : {}).filter((e): e is [string, Rec] => isObj(e[1]));

const get = (f: TurnFacts, args: string) => `poof_status_get { gameId: "${f.gameId}"${args} }`;
const write = (f: TurnFacts, args: string) => `poof_status_write { gameId: "${f.gameId}", ${args} }`;

function limited(lines: string[], rest: string): string[] {
  return lines.length > NEXT_PER_RULE ? [...lines.slice(0, NEXT_PER_RULE), `${lines.length - NEXT_PER_RULE} more ${rest}`] : lines;
}

const someIds = (ids: string[]) => `${ids.slice(0, IDS_SHOWN).join(', ')}${ids.length > IDS_SHOWN ? ` and ${ids.length - IDS_SHOWN} more` : ''}`;

function ownerAnswers(f: TurnFacts): string[] {
  if (f.owner.unread) return [`Agent: what the owner did could not be read (${f.owner.unread}). Call poof_inbox { gameId: "${f.gameId}" }.`];
  if (!f.owner.count) return [];
  return [`Agent: the owner did ${f.owner.count} thing(s) since your last turn. Read poof_inbox { gameId: "${f.gameId}" }, do each, and settle it with poof_inbox_ack.`];
}

function unreadable(f: TurnFacts): string[] {
  return limited(arr(f.snap.unreadable).filter(isObj).map((u) =>
    `Agent: stored ${String(u.what)}${u.id ? ` "${String(u.id)}"` : ''} can not be read. Write it again (${repairCall(f.gameId, u.repair, u.id)}).`),
  `unreadable: see "unreadable" above.`);
}

/** What to do about the first reason a claim does not stand (the reasons are written by `unprovenReasons` in the app). */
function proveAgain(reason: string): string {
  if (/ fails\.$/.test(reason)) return 'Fix what it found, then run it again and record the result';
  if (/passed (?:for an earlier answer|before this answer was given)\.$/.test(reason)) return 'Build what the answer says now, then run the check again and record the result';
  if (/names no file/.test(reason)) return 'Record it again with a runRef naming its check file';
  if (/changed since|not there| ran on commit /.test(reason)) return 'Run it again on the files as they are now and record the result';
  if (/says itself that the check failed/.test(reason)) return 'Fix what it found, then run it again and record the result';
  if (/is empty|not a check file|too large to be a check file|what it counted|counted nothing/.test(reason)) return 'Have the check write pof.evidence/1 with counts and the commit, then record it again';
  return 'Run a check and record it with its report';
}

function unproven(f: TurnFacts): string[] {
  return limited(decisionsOf(f.snap).filter(([, d]) => arr(d.unproven).length).map(([id, d]) =>
    `Agent: ${id} is not proven: ${cut(arr(d.unproven)[0], 90)} ${proveAgain(String(arr(d.unproven)[0]))} (${write(f, `op: "addEvidence", dimension: "${id}", …`)}).`),
  `claims do not stand: see "unproven".`);
}

function problems(f: TurnFacts): string[] {
  // The snapshot ranks them: blocked before attention, then by impact.
  const done = answered(f).problems;
  // A problem that asks the owner, and they have answered, is the inbox's line, not theirs again.
  const open = arr(f.snap.blockers).filter(isObj).filter((b) => !(done.has(String(b.id)) && isObj(b.action) && b.action.needsHuman));
  return limited(open.map((b) => {
    const action = isObj(b.action) ? b.action : {};
    const choices = arr(action.choices).filter(isObj).map((c) => String(c.label));
    const what = `${String(b.severity)} problem ${String(b.id)} (${String(b.dimension)}) "${cut(b.title, 70)}"`;
    return action.needsHuman
      ? `Owner: ${what}: ${choices.length ? `choose ${choices.join(' or ')}` : 'answer it'} on the Floor Plan.`
      : `Agent: ${what}: fix it, then ${write(f, `op: "fixProblem", id: "${String(b.id)}", note`)}.`;
  }), `open problems: ${get(f, ', part: "problems"')}.`);
}

function decidedNotBuilt(f: TurnFacts): string[] {
  const ids = decisionsOf(f.snap).filter(([, d]) => {
    const prov = isObj(d.provenance) ? d.provenance : {};
    const passed = isObj(prov.evidence) && prov.evidence.passed === true;
    return (d.state === 'confirmed' || d.state === 'locked') && !passed && !arr(d.unproven).length;
  }).map(([id]) => id);
  return ids.length
    ? [`Agent: ${ids.length} decided and nothing shows them built: ${someIds(ids)}. Build what they call for, then record the check (${write(f, 'op: "addEvidence", …')}).`]
    : [];
}

function workAndThoughts(f: TurnFacts): string[] {
  const live = arr(f.snap.thoughts).filter(isObj).filter((t) => !(THOUGHT_ENDED as readonly unknown[]).includes(t.state));
  const ids = new Set(live.map((t) => t.id));
  const all = arr(f.snap.work).filter(isObj);
  // A thought's own work run is said with the thought (linked by `thoughtId`), never twice.
  const work = all.filter((w) => !(w.thoughtId && ids.has(w.thoughtId)));
  const done = answered(f).thoughts;
  const runs = ['running', 'paused', 'planned'].flatMap((state) => work.filter((w) => w.state === state).map((w) =>
    `Agent: ${state} work ${String(w.id)} "${cut(w.title, 60)}": ${state === 'planned' ? 'start it' : 'carry on, and keep it current'} (${write(f, `op: "logWork", id: "${String(w.id)}", state, note`)}).`));
  const thoughts = live.flatMap((t) => {
    const name = `thought ${String(t.id)} "${cut(t.title, 60)}"`;
    if (t.state === 'review' || t.state === 'stuck' || t.state === 'interrupted') {
      return done.has(String(t.id)) ? [] : [`Owner: ${name} is ${t.state} and waits for you in the Hall.`];
    }
    const run = all.find((w) => w.thoughtId === t.id);
    return t.state === 'running' || t.state === 'applying'
      ? [`${t.worker === 'session' ? 'Agent' : 'Poof'}: ${name} is ${t.state}${run ? ` (work ${String(run.id)})` : ''}: ${get(f, `, thought: "${String(t.id)}"`)}.`]
      : [];
  });
  return [...limited(thoughts, `thoughts: see "thoughts".`), ...limited(runs, `work runs: ${get(f, ', part: "work"')}.`)];
}

function forTheOwner(f: TurnFacts): string[] {
  const done = answered(f).decisions;
  const of = (state: string) => decisionsOf(f.snap).filter(([id, d]) => d.state === state && !done.has(id)).map(([id]) => id);
  const asked = of('asked');
  const proposed = of('proposed');
  return [
    ...(asked.length ? [`Owner: answer ${asked.length} asked decision(s): ${someIds(asked)}. (Agent: ask them in chat, one at a time.)`] : []),
    ...(proposed.length ? [`Owner: confirm or change ${proposed.length} draft(s) on the Floor Plan: ${someIds(proposed)}.`] : []),
  ];
}

function toDraft(f: TurnFacts): string[] {
  const open = decisionsOf(f.snap).filter(([, d]) => d.state === 'open').map(([id]) => id);
  return open.length
    ? [`Agent: ${open.length} decision(s) are open. Draft the ones the game's files answer (${write(f, 'op: "writeDecision", action: "propose", …')}); their questions: ${get(f, ', state: "open"')}.`]
    : [];
}

export const NEXT_RULES: ReadonlyArray<(f: TurnFacts) => string[]> = [
  ownerAnswers,
  unreadable, unproven, problems,
  decidedNotBuilt,
  workAndThoughts,
  forTheOwner,
  toDraft,
];

export function nextSteps(f: TurnFacts): string[] {
  const lines = NEXT_RULES.flatMap((rule) => rule(f));
  return lines.length ? lines : ['Nothing is waiting: no owner item, no failing claim, no open problem, no work logged.'];
}
