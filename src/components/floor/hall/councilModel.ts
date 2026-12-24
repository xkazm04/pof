/**
 * The Hall's words for a council run (pure): each seat's state, what happened to the run and what the owner can do,
 * and what was used in the units the CLIs reported. Nothing here names a model for a blind run (the read model already
 * left it out) and no price is ever worked out.
 */
import type { CouncilRunView, CouncilSeatView } from '@/lib/council/view';
import type { HallOperation } from '@/lib/floor/types';
import type { Docket } from './docket';
import { count } from './format';

export const councilOf = (op: HallOperation | undefined): CouncilRunView | undefined =>
  (op?.kind === 'council-run' ? (op as HallOperation & { council?: CouncilRunView }).council : undefined);

/** The newest council run of an open question, when the Hall lists one. */
export function latestRunOf(d: Docket, explorationId: string): CouncilRunView | undefined {
  const mine = d.ops.filter((e) => councilOf(e.op) && (e.op?.links as { exploration?: unknown } | undefined)?.exploration === explorationId);
  return councilOf([...mine].sort((a, b) => String(b.op?.at).localeCompare(String(a.op?.at)))[0]?.op);
}

export const isWorking = (r: CouncilRunView) => r.state === 'running' || r.state === 'queued';

export const resultWord: Record<string, string> = { text: 'a written answer', image: 'one picture', spike: 'a small web page you can try' };

const minutes = (from: string | undefined, to: number) => (from ? Math.max(0, Math.floor((to - Date.parse(from)) / 60_000)) : 0);

/** The runner's error in the owner's words. */
export function reason(error: string | undefined): string {
  if (!error) return 'no reason was given';
  const clean = error.replace(/<seat>/g, 'the model');
  const limit = /^(run|seat) timed out after (\d+) s/.exec(clean);
  if (limit) return `it reached the ${limit[1] === 'run' ? 'run' : 'seat'} limit of ${Math.round(Number(limit[2]) / 60)} minutes`;
  if (clean.startsWith('server restarted')) return 'Poof restarted while it was working';
  return clean;
}

export function seatWords(s: CouncilSeatView, now: number): string {
  if (s.state === 'pending') return 'Waiting for a free place';
  if (s.state === 'running') {
    const m = minutes(s.startedAt, now);
    return m < 1 ? 'Working for under a minute' : `Working for ${count(m, 'minute')}`;
  }
  if (s.state === 'done') return 'Finished';
  const kept = s.partial ? ' What it had written is kept, unfinished.' : '';
  if (s.error?.startsWith('cancelled')) return `Stopped.${kept}`;
  return `Failed: ${reason(s.error).replace(/\.$/, '')}.${kept}`;
}

/** What happened to the run and what the owner can do; `question` = it was asked from a question of theirs. */
export function runWords(r: CouncilRunView, question: boolean): string {
  const done = r.seats.filter((s) => s.state === 'done').length;
  const kept = r.seats.filter((s) => s.state !== 'done' && s.partial).length;
  const all = r.seats.length;
  if (isWorking(r)) return `The council is working: ${done} of ${count(all, 'seat')} finished.${question ? ' The options appear here as a new round when the last one ends. You can leave this page.' : ''}`;
  const restarted = r.seats.some((s) => s.error?.startsWith('server restarted'));
  const why = restarted ? 'Poof restarted while it was working. ' : r.seats.some((s) => s.error?.startsWith('run timed out')) ? 'It reached the run time limit. ' : r.state === 'cancelled' ? 'You or the agent stopped it. ' : '';
  const again = question ? 'You can ask the council again, ask the agent for a round, or write your own answer.' : 'The agent that asked can start it again.';
  if (done === all) return question ? 'The council finished. Its options are a round of this question.' : 'The council finished.';
  if (!done && !kept) return `${why}No seat produced anything, so there is no new round. ${again}`;
  return `${why}This round is partial: ${done} of ${count(all, 'seat')} finished${kept ? `, and ${count(kept, 'unfinished piece')} is kept` : ''}. ${again}`;
}

const n = (x: number) => x.toLocaleString('en-US');

/** What the run used so far, in the stored units. */
export function usageWords(r: CouncilRunView): string {
  const calls = count(r.calls, 'CLI run');
  if (!r.reported) return `${calls}. Tokens: not reported.`;
  const rest = r.calls - r.reported;
  return `${calls}. ${n(r.inputTokens ?? 0)} tokens in, ${n(r.outputTokens ?? 0)} out${rest > 0 ? `, from ${r.reported} of them; ${rest === 1 ? 'the other has not reported' : `${rest} have not reported`}` : ''}.`;
}

export const seatUsage = (s: CouncilSeatView) => (s.inputTokens === undefined && s.outputTokens === undefined
  ? 'tokens not reported' : `${n(s.inputTokens ?? 0)} tokens in, ${n(s.outputTokens ?? 0)} out`);

export const startedByWords = (r: CouncilRunView) => (r.startedBy === 'owner' ? 'Started by you, from the Hall' : `Started by an agent or tool that calls itself "${r.origin}"`);
