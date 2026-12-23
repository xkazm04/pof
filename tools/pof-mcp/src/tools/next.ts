/**
 * The order of what to do next, written once. Each rule reads the same facts and returns its lines; `NEXT_RULES` is the
 * order: the owner's answers, what is broken, what is decided and not built, what is planned, what waits for the owner,
 * what is still to be drafted. Every line says who must act and names the call. No engine, genre or kind of game is
 * assumed.
 */

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export interface TurnFacts {
  gameId: string;
  snap: Rec;
  /** How many inbox items wait, or why they could not be read. */
  owner: { count: number; unread?: string };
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
    `Agent: stored ${String(u.what)}${u.id ? ` "${String(u.id)}"` : ''} can not be read. Write it again (${write(f, `op: "${String(u.repair)}", …`)}).`),
  `unreadable: see "unreadable" above.`);
}

function unproven(f: TurnFacts): string[] {
  return limited(decisionsOf(f.snap).filter(([, d]) => arr(d.unproven).length).map(([id, d]) =>
    `Agent: ${id} is not proven: ${cut(arr(d.unproven)[0], 90)} Run the check again and record it (${write(f, `op: "addEvidence", dimension: "${id}", …`)}).`),
  `claims do not stand: see "unproven".`);
}

function problems(f: TurnFacts): string[] {
  // The snapshot ranks them: blocked before attention, then by impact.
  return limited(arr(f.snap.blockers).filter(isObj).map((b) => {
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
  const work = arr(f.snap.work).filter(isObj);
  const runs = ['running', 'paused', 'planned'].flatMap((state) => work.filter((w) => w.state === state).map((w) =>
    `Agent: ${state} work ${String(w.id)} "${cut(w.title, 60)}": ${state === 'planned' ? 'start it' : 'carry on, and keep it current'} (${write(f, `op: "logWork", id: "${String(w.id)}", state, note`)}).`));
  const thoughts = arr(f.snap.thoughts).filter(isObj).flatMap((t) => {
    const name = `thought ${String(t.id)} "${cut(t.title, 60)}"`;
    if (t.state === 'review' || t.state === 'stuck' || t.state === 'interrupted') return [`Owner: ${name} is ${t.state} and waits for you in the Hall.`];
    return t.state === 'running' || t.state === 'applying' ? [`${t.worker === 'session' ? 'Agent' : 'Poof'}: ${name} is ${t.state}: ${get(f, `, thought: "${String(t.id)}"`)}.`] : [];
  });
  return [...limited(thoughts, `thoughts: see "thoughts".`), ...limited(runs, `work runs: ${get(f, ', part: "work"')}.`)];
}

function forTheOwner(f: TurnFacts): string[] {
  const of = (state: string) => decisionsOf(f.snap).filter(([, d]) => d.state === state).map(([id]) => id);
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
