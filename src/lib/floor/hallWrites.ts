/**
 * The Hall's write client (port WP-U4): the ONLY place the Hall writes, and only through the existing doors, each
 * human-gated with a fresh page token (`GET .../status/gate`) under the one shared header name:
 *
 *   - an answer, a confirm, a move or a problem choice  -> `POST .../status/actions`  (`recordOwnerAction`)
 *   - a variant pick, an override, verdicts, a new round -> `POST .../studio/submit`   (`submit`)
 *   - the move from onboarding to production             -> `POST .../studio/handoff`  (idempotent)
 *
 * Neither door has an undo: a recorded write is recorded (a later answer supersedes a pending one). Every call answers
 * a `Result`, never throws and never waits longer than `UI_TIMEOUTS.floorWriteReply`; a write whose reply was lost
 * answers `UNANSWERED`, because it may have been recorded.
 * Client-safe: wire types only.
 */
import { UI_TIMEOUTS } from '@/lib/constants';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import { err, ok, type Result } from '@/types/result';

const g = (id: string) => `/api/games/${encodeURIComponent(id)}`;

export const hallDoors = {
  gate: (id: string) => `${g(id)}/status/gate`,
  actions: (id: string) => `${g(id)}/status/actions`,
  submit: (id: string) => `${g(id)}/studio/submit`,
  handoff: (id: string) => `${g(id)}/studio/handoff`,
} as const;

export type HallDoor = 'status/actions' | 'studio/submit' | 'studio/handoff';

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
  override?: string;
  more?: { direction: string };
  /** true sets the question aside, false takes it up again. */
  park?: boolean;
  note?: string;
}

/** What one write will do, decided before Enter and shown to the owner as `says`. */
export type HallWrite =
  | { door: 'status/actions'; body: StatusActionBody; says: string }
  | { door: 'studio/submit'; body: StudioSubmitBody; says: string }
  | { door: 'studio/handoff'; says: string };

/** What the door answered, in words for the session log. */
export interface WriteReceipt { door: HallDoor; summary: string; refs: Record<string, string> }

/** The error of a write that left and got no reply: nobody here can say whether the door recorded it. */
export const UNANSWERED = 'No reply came back, so this may have been recorded. Look at the item before you send it again.';

type Envelope<T> = { success?: boolean; data?: T; error?: string };

async function call<T>(url: string, init?: RequestInit): Promise<Result<T, string>> {
  // The Hall sends one answer at a time, so a reply that never comes would lock every later one.
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), UI_TIMEOUTS.floorWriteReply);
  try {
    const res = await fetch(url, { cache: 'no-store', ...init, signal: wait.signal });
    let body: Envelope<T> | null = null;
    try { body = (await res.json()) as Envelope<T>; } catch { /* reported with the HTTP status below */ }
    if (body?.success) return ok(body.data as T);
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
async function gateToken(gameId: string): Promise<Result<string, string>> {
  const r = await call<{ token?: unknown }>(hallDoors.gate(gameId));
  if (r.ok && typeof r.data?.token === 'string') return ok(r.data.token);
  return err(`${r.ok ? 'Poof gave this page no permission to answer' : r.error.replace(/[.\s]+$/, '')}. Nothing was sent; your answer is still here.`);
}

const post = (body: unknown, token: string): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', [STATUS_GATE_HEADER]: token },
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
  const t = await gateToken(gameId);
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
    const summary = refs.inboxId ? 'Recorded as the answer; the agent reads it next'
      : refs.requestId ? 'Recorded as a request to the agent' : 'Recorded in the Studio';
    return ok({ door: w.door, refs, summary });
  }
  const r = await call<unknown>(hallDoors.handoff(gameId), post({}, t.data));
  if (!r.ok) return r;
  const already = !!r.data && typeof r.data === 'object' && (r.data as Record<string, unknown>).already === true;
  return ok({ door: w.door, refs: pick(r.data, ['workId', 'requestId', 'phase']), summary: already ? 'Already handed off; nothing new was written' : 'Handed off to the agent' });
}
