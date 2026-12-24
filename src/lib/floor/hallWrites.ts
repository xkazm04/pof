/**
 * The Hall's write client (port WP-U4): the ONLY place the Hall writes, and only through the existing doors, each
 * human-gated with a fresh page token (`GET .../status/gate`) under the one shared header name:
 *
 *   - an answer, a confirm, a move or a problem choice  -> `POST .../status/actions`  (`recordOwnerAction`)
 *   - a variant pick, an override, verdicts, a new round -> `POST .../studio/submit`   (`submit`)
 *   - the move from onboarding to production             -> `POST .../studio/handoff`  (idempotent)
 *   - a whole casting round's verdicts                   -> `POST .../voice/casting/submit` (the Voice room's token)
 *   - a thought's review, resume or cancel               -> `POST .../thoughts/[id]/{review,resume,cancel}`
 *   - a new thought, sent from any place of the plan     -> `POST .../thoughts` (`sendNewThought`)
 *   - a council round                                    -> `studio/submit` with `more.preset`; its facts from
 *     `GET /api/council/presets?facts=1` (`readCouncilFacts`), its Stop `DELETE /api/council/runs/...` (`stopCouncil`)
 *
 * Neither door has an undo: a recorded write is recorded (a later answer supersedes a pending one). Every call answers
 * a `Result`, never throws and never waits longer than `UI_TIMEOUTS.floorWriteReply`; a write whose reply was lost
 * answers `UNANSWERED`, because it may have been recorded.
 * Client-safe: wire types only.
 */
import type { CreateThoughtBody, ReviewThoughtBody } from '@pof-std/contracts';
import type { CouncilFacts } from '@/lib/council/view';
import { VOICE_GATE_HEADER } from '@/lib/voice/gateHeader';
import { UI_TIMEOUTS } from '@/lib/constants';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import { err, ok, type Result } from '@/types/result';

const g = (id: string) => `/api/games/${encodeURIComponent(id)}`;

export const hallDoors = {
  gate: (id: string) => `${g(id)}/status/gate`,
  actions: (id: string) => `${g(id)}/status/actions`,
  submit: (id: string) => `${g(id)}/studio/submit`,
  handoff: (id: string) => `${g(id)}/studio/handoff`,
  voiceGate: (id: string) => `${g(id)}/voice/gate`,
  casting: (id: string) => `${g(id)}/voice/casting/submit`,
  councilFacts: () => '/api/council/presets?facts=1',
  councilRun: (run: string, seat?: string) => `/api/council/runs/${encodeURIComponent(run)}${seat ? `/seats/${encodeURIComponent(seat)}` : ''}`,
  thoughts: (id: string) => `${g(id)}/thoughts`,
  thought: (id: string, thought: string, move: ThoughtMove) => `${g(id)}/thoughts/${encodeURIComponent(thought)}/${move}`,
} as const;

export type HallDoor = 'status/actions' | 'studio/submit' | 'studio/handoff' | 'thoughts' | 'voice/casting';
export type ThoughtMove = 'review' | 'resume' | 'cancel';

/** `POST .../status/actions` body (`OwnerAction`): exactly one of `dimension`, `problemId`, `gate` (a failed check) or `inboxId` (dismiss). */
export interface StatusActionBody {
  kind: 'answer' | 'decide-for-me' | 'move' | 'recheck' | 'reviewed' | 'dismiss';
  /** `dismiss`: the click the agent could not apply. */
  inboxId?: string;
  dimension?: string;
  problemId?: string;
  gate?: string;
  /** A judge review: the time of the newest failure on the page, so a newer one is never answered unread. */
  seen?: string;
  /** Confirming names the draft that was read, so the door refuses it when the agent has replaced it since. */
  draft?: string;
  value?: string;
  choice?: string;
  /** The owner's words beside the answer; the agent reads them as `payload.note`. */
  note?: string;
}

/** `POST .../studio/submit` body (`StudioSubmit`): verdicts and notes, then at most one of pick / override / more / park. */
export interface StudioSubmitBody {
  explorationId: string;
  verdicts: { variantId: string; verdict: 'keep' | 'drop' | 'none'; note?: string }[];
  pickVariantId?: string;
  /** Ends the question with every option marked keep. */
  finish?: 'kept';
  override?: string;
  /** `preset` = a council of those seats makes the round; without it the agent is asked. */
  more?: { direction: string; preset?: string; kind?: 'text' | 'image' | 'spike' };
  /** true sets the question aside, false takes it up again. */
  park?: boolean;
  note?: string;
}

/** `POST .../voice/casting/submit` body: a verdict on every voice of the open round, at most one of them `cast`. */
export interface CastingBody {
  roundId: string;
  verdicts: { voiceId: string; verdict: 'cast' | 'iterate' | 'decline'; note?: string }[];
  note?: string;
}

/** What one write will do, decided before Enter and shown to the owner as `says`. */
export type HallWrite =
  | { door: 'status/actions'; body: StatusActionBody; says: string }
  | { door: 'studio/submit'; body: StudioSubmitBody; says: string }
  | { door: 'studio/handoff'; says: string }
  /** `gameId`: the ROUND's game, which may differ from the Hall's. */
  | { door: 'voice/casting'; gameId: string; body: CastingBody; says: string }
  | { door: 'thoughts'; id: string; move: 'review'; body: ReviewThoughtBody & { commandsSeen?: string }; says: string }
  /** `again`: the thought was not stopped; the owner only sends its message to their session once more. */
  | { door: 'thoughts'; id: string; move: 'resume' | 'cancel'; again?: boolean; commandsSeen?: string; says: string };

/** What the door answered, in words for the session log. */
export interface WriteReceipt {
  door: HallDoor; summary: string; refs: Record<string, string>;
  /** Recorded, but something beside it did not work: the owner is told. */
  warning?: string;
}

/** The error of a write refused because the matter is no longer what the page showed: the page is read again. */
export const CHANGED = 'Poof refused it, and the page is read again.';

/** The error of a write that left and got no reply: nobody here can say whether the door recorded it. */
export const UNANSWERED = 'No reply came back, so this may have been recorded. Look at the item before you send it again.';

type Envelope<T> = { success?: boolean; data?: T; error?: string };

async function call<T>(url: string, init?: RequestInit, conflict?: string): Promise<Result<T, string>> {
  // The Hall sends one answer at a time, so a reply that never comes would lock every later one.
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), UI_TIMEOUTS.floorWriteReply);
  try {
    const res = await fetch(url, { cache: 'no-store', ...init, signal: wait.signal });
    let body: Envelope<T> | null = null;
    try { body = (await res.json()) as Envelope<T>; } catch { /* reported with the HTTP status below */ }
    if (body?.success) return ok(body.data as T);
    if (res.status === 409 && conflict) return err(`${conflict} ${body?.error ?? ''}`.trim());
    return err(body?.error || `Request failed (HTTP ${res.status})`);
  } catch {
    if (init?.method === 'POST') return err(UNANSWERED);
    if (wait.signal.aborted) return err(`Poof did not reply within ${UI_TIMEOUTS.floorWriteReply / 1000} seconds`);
    return err('Poof could not be reached');
  } finally {
    clearTimeout(timer);
  }
}

/** A page token minted for this click (cheap, never cached across clicks). */
async function gateToken(url: string, kept = 'your answer is still here'): Promise<Result<string, string>> {
  const r = await call<{ token?: unknown }>(url);
  if (r.ok && typeof r.data?.token === 'string') return ok(r.data.token);
  return err(`${r.ok ? 'Poof gave this page no permission to answer' : r.error.replace(/[.\s]+$/, '')}. Nothing was sent; ${kept}.`);
}

/**
 * One write of a floor button to a route the Hall does not own, with a page token minted for this press. `body` is sent
 * as it is, so a file the owner picked arrives unchanged.
 */
export async function pageWrite<T>(gameId: string, url: string, method: 'POST' | 'DELETE', body?: string): Promise<Result<T, string>> {
  const t = await gateToken(hallDoors.gate(gameId), 'nothing was changed');
  if (!t.ok) return t;
  return call<T>(url, { method, headers: { 'Content-Type': 'application/json', [STATUS_GATE_HEADER]: t.data }, ...(body === undefined ? {} : { body }) });
}

const post = (body: unknown, token: string, header: string = STATUS_GATE_HEADER): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', [header]: token },
  body: JSON.stringify(body),
});

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const pick = (o: unknown, keys: string[]): Record<string, string> => {
  const out: Record<string, string> = {};
  if (o && typeof o === 'object') for (const k of keys) { const v = str((o as Record<string, unknown>)[k]); if (v) out[k] = v; }
  return out;
};

/** Sends one write through its door. The receipt names what the server recorded (inbox id, request id, ...). */
export async function sendHallWrite(gameId: string, w: HallWrite): Promise<Result<WriteReceipt, string>> {
  if (w.door === 'voice/casting') return sendCasting(w);
  const t = await gateToken(hallDoors.gate(gameId));
  if (!t.ok) return t;
  if (w.door === 'status/actions') {
    const r = await call<unknown>(hallDoors.actions(gameId), post(w.body, t.data));
    if (!r.ok) return r;
    const refs = pick(r.data, ['inboxId', 'supersededId']);
    if (w.body.kind === 'dismiss') return ok({ door: w.door, refs, summary: 'Dismissed; nothing was sent to the agent' });
    return ok({ door: w.door, refs, summary: `Recorded; the agent reads it next${refs.supersededId ? ' (it replaces your earlier pending click)' : ''}` });
  }
  if (w.door === 'studio/submit') {
    const r = await call<unknown>(hallDoors.submit(gameId), post(w.body, t.data));
    if (!r.ok) return r;
    const refs = pick(r.data, ['inboxId', 'requestId', 'roundId', 'councilRunId']);
    // A council that did not start says why; the direction is then with the agent.
    const warning = str((r.data as { note?: unknown } | undefined)?.note);
    if (warning) return ok({ door: w.door, refs, summary: warning, warning });
    const summary = refs.councilRunId ? 'The council started' : refs.inboxId ? 'Recorded as the answer; the agent reads it next'
      : refs.requestId ? 'Recorded as a request to the agent' : 'Recorded in the Studio';
    return ok({ door: w.door, refs, summary });
  }
  if (w.door === 'thoughts') return sendThought(gameId, w, t.data);
  const r = await call<unknown>(hallDoors.handoff(gameId), post({}, t.data));
  if (!r.ok) return r;
  const already = !!r.data && typeof r.data === 'object' && (r.data as Record<string, unknown>).already === true;
  return ok({ door: w.door, refs: pick(r.data, ['workId', 'requestId', 'phase']), summary: already ? 'Already handed off; nothing new was written' : 'Handed off to the agent' });
}

/** What the owner reads before a council starts. No model is called for it. */
export async function readCouncilFacts(gameId: string): Promise<Result<CouncilFacts, string>> {
  const t = await gateToken(hallDoors.gate(gameId), 'nothing was started');
  if (!t.ok) return t;
  return call<CouncilFacts>(hallDoors.councilFacts(), { headers: { [STATUS_GATE_HEADER]: t.data } });
}

/** The owner's Stop: the whole run, or one seat by its letter. Only that run's processes are ended. */
export async function stopCouncil(gameId: string, runId: string, seat?: string): Promise<Result<null, string>> {
  const t = await gateToken(hallDoors.gate(gameId), 'nothing was stopped');
  if (!t.ok) return t;
  const r = await call<unknown>(hallDoors.councilRun(runId, seat), { method: 'DELETE', headers: { [STATUS_GATE_HEADER]: t.data } });
  if (r.ok) return ok(null);
  return err(r.error === UNANSWERED || r.error === 'Poof could not be reached' ? 'No reply came back, so it may or may not have been stopped. The seats below say which.' : r.error);
}

/** The error of a new thought that left and got no reply. */
export const THOUGHT_UNANSWERED = 'No reply came back, so the thought may have been recorded. Look in the Hall before you send it again. Your words are still here.';

/** What the door answered to a new thought: its id, and why the hidden run did not start, when it did not. */
export interface ThoughtSent { thoughtId?: string; runner?: string }

/** A new thought, the owner's words and who works them. */
export async function sendNewThought(gameId: string, body: CreateThoughtBody): Promise<Result<ThoughtSent, string>> {
  const t = await gateToken(hallDoors.gate(gameId), 'your words are still here');
  if (!t.ok) return t;
  const r = await call<{ thought?: { id?: unknown }; runner?: unknown }>(hallDoors.thoughts(gameId), post(body, t.data));
  if (!r.ok) return r.error === UNANSWERED ? err(THOUGHT_UNANSWERED) : r;
  const thoughtId = str(r.data?.thought?.id), runner = str(r.data?.runner);
  return ok({ ...(thoughtId ? { thoughtId } : {}), ...(runner ? { runner } : {}) });
}

/** A thought move. A hidden run that refused to start does not undo the owner's answer; its words come back as `warning`. */
async function sendThought(gameId: string, w: Extract<HallWrite, { door: 'thoughts' }>, token: string): Promise<Result<WriteReceipt, string>> {
  const r = await call<unknown>(hallDoors.thought(gameId, w.id, w.move), post(w.move === 'review' ? w.body : w.commandsSeen ? { commandsSeen: w.commandsSeen } : {}, token), CHANGED);
  if (!r.ok) return r;
  const runner = str((r.data as { runner?: unknown } | undefined)?.runner);
  const done = w.move === 'review' ? { approve: 'Approved', 'send-back': 'Sent back', pick: 'Variant picked' }[w.body.action]
    : w.move === 'cancel' ? 'Cancelled' : w.again ? 'Sent to your session again' : 'Resumed';
  const warning = runner ? `${done}, but the run did not start: ${runner}` : undefined;
  return ok({ door: w.door, refs: { thoughtId: w.id }, summary: warning ?? done, ...(warning ? { warning } : {}) });
}

/** The owner's round. A cast also saves the voice at the provider; when that fails the route says so in `warning`. */
async function sendCasting(w: Extract<HallWrite, { door: 'voice/casting' }>): Promise<Result<WriteReceipt, string>> {
  const t = await gateToken(hallDoors.voiceGate(w.gameId));
  if (!t.ok) return t;
  const r = await call<unknown>(hallDoors.casting(w.gameId), post(w.body, t.data, VOICE_GATE_HEADER), CHANGED);
  if (!r.ok) return r;
  const warning = str((r.data as { warning?: unknown } | undefined)?.warning);
  const done = w.body.verdicts.some((v) => v.verdict === 'cast') ? 'Voice cast' : 'Round closed with nobody cast';
  return ok({ door: w.door, refs: { roundId: w.body.roundId }, summary: warning ? `${done}. ${warning}` : done, ...(warning ? { warning } : {}) });
}
