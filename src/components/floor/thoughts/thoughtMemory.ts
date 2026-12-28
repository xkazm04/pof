/**
 * The owner's unsent thought, per game, and the one send of it. It lives outside the dialog, so closing it, moving to
 * another place or a slow reply loses neither the words nor the answer, and one press is one write. What is unsent (the
 * words, kind, worker and records) is also kept for this tab, so a reload or a crash does not lose it.
 */
import { useSyncExternalStore } from 'react';
import type { ThoughtKind, ThoughtWorker } from '@pof-std/contracts';
import { THOUGHT_KINDS, THOUGHT_KIND_ROOM, THOUGHT_RECORDS_MAX } from '@pof-std/contracts/plain';
import { sendNewThought, THOUGHT_UNANSWERED, type ThoughtSent } from '@/lib/floor/hallWrites';
import { invalidateFloor } from '../data/floorSource';
import { partIn, type PagePart } from '@/lib/floor/parts';
import { PART_PARAM, stepSlug, STEP_PARAM } from '@/lib/floor/url';
import { unsentThought, type UnsentHanded } from '@/lib/floor/doorUnsent';
import { readTab, writeTab } from '../shared/tabKept';

/** Records taken from a room's list (or the one record of the open page), and the ones the owner has unticked. */
export interface Handed {
  room: string;
  roomName: string;
  /** The list's search and filters, in words. */
  filter?: string;
  items: { id: string; name: string; open: string[] }[];
  out: ReadonlySet<string>;
  /** `page` = attached from a record's own page (it can be had again there); else a list the owner took. */
  from?: 'page';
  page?: { kind: string; key: string };
  step?: { slug: string; name: string };
  /** The one part of the record the owner chose; they can take it off. */
  part?: Pick<PagePart, 'type' | 'id' | 'name'>;
  /** An entry of the lore, not a record of a room; `ownerDecides` for a hole only the owner can close. */
  lore?: { ownerDecides: boolean };
}

/** The record whose page is open, as that page knows it. */
export interface RecordTarget {
  room: string;
  roomName: string;
  id: string;
  name: string;
  open: string[];
  /** The page it opens at; a record handed from the Story map may have none. */
  page?: { kind: string; key: string };
  /** The names of the page's steps: the address says which one is shown. */
  steps: string[];
  /** What can be pointed at on the page: the address says which one is chosen. */
  parts?: PagePart[];
  lore?: Handed['lore'];
  /** What the page says about it (a problem, a number): a composer without words of the owner opens with this. */
  says?: string;
}

export const chosenOf = (h: Handed) => h.items.filter((i) => !h.out.has(i.id));

export interface ThoughtKept {
  text: string;
  /** The kind the owner chose; `null` = the room's, or "other". */
  kind: ThoughtKind | null;
  worker: ThoughtWorker;
  sending: boolean;
  /** The sentence a page put in `text`. While `text` is still that, it is not the owner's, and never outlives its record. */
  said: string | null;
  /** The records the thought is about; `null` = about none. */
  records: Handed | null;
  /** The other choice: what `records` was before a record's page took its place. Never sent; one press brings it back. */
  other: Handed | null;
  /** A room asked for the composer. */
  asked: boolean;
  /** A composer is on the page and can write to this game (never on staged data). */
  canHand: boolean;
  /** Why the last send did not work; the words are still here. */
  error: string | null;
  /** The last send that the door recorded, until the owner closes its notice. */
  sent: (ThoughtSent & { worker: ThoughtWorker }) | null;
}

const EMPTY: ThoughtKept = { text: '', said: null, kind: null, worker: 'session', sending: false, records: null, other: null, asked: false, canHand: false, error: null, sent: null };
const STORE = 'pof:thought:';
/** Said after a reload of a thought that had left and got no reply before the page went. */
export const THOUGHT_MAYBE_SENT = 'The page was reloaded before Poof replied, so this thought may have been recorded. Look in the Hall before you send it again. Your words are still here.';
/** The fields a change of which is written to the tab. */
const KEPT_FIELDS = ['text', 'said', 'kind', 'worker', 'records', 'other', 'sending', 'error'] as const;

const asHanded = (h: UnsentHanded | null): Handed | null => h && { ...h, out: new Set(h.out), part: h.part as Handed['part'] };
const asStored = (h: Handed | null) => h && { ...h, out: [...h.out] };

function stored(gameId: string): ThoughtKept {
  const u = unsentThought(readTab(STORE + gameId));
  if (!u) return EMPTY;
  const { text, said, kind, worker } = u;
  return { ...EMPTY, text, said, kind, worker, records: asHanded(u.records), other: asHanded(u.other), error: u.unsure ? THOUGHT_MAYBE_SENT : null };
}

/** Never `sending` or an answer of the server. Nothing typed and nothing handed = no entry, so a sent thought is gone. */
function keep(gameId: string, k: ThoughtKept): void {
  const unsure = k.sending || k.error === THOUGHT_UNANSWERED || k.error === THOUGHT_MAYBE_SENT;
  writeTab(STORE + gameId, k.text || k.records || k.other
    ? JSON.stringify({ text: k.text, said: k.said, kind: k.kind, worker: k.worker, records: asStored(k.records), other: asStored(k.other), unsure })
    : null);
}

const kept = new Map<string, ThoughtKept>();
const listeners = new Set<() => void>();
/** The record on screen, per game. Outside the kept state: opening a page draws nothing new. */
const looking = new Map<string, RecordTarget>();
const ownWords = (k: ThoughtKept): string => (k.text === k.said ? '' : k.text);

/** The step the address names, when the record has it. */
function stepShown(steps: readonly string[]): { slug: string; name: string } | undefined {
  const slug = new URLSearchParams(window.location.search).get(STEP_PARAM);
  const name = slug ? steps.find((n) => stepSlug(n) === slug) : undefined;
  return name && slug ? { slug, name } : undefined;
}
/** The part the address names, when the record has it now. */
function partShown(parts: readonly PagePart[]): Handed['part'] {
  const part = partIn(parts, new URLSearchParams(window.location.search).get(PART_PARAM) ?? '');
  return part && { type: part.type, id: part.id, name: part.name };
}
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

/** The kind whose room this is, when the contract's mapping names exactly one. */
export function kindOfRoom(room: string | undefined): ThoughtKind | undefined {
  const of = THOUGHT_KINDS.filter((k) => THOUGHT_KIND_ROOM[k] === room);
  return of.length === 1 ? of[0] : undefined;
}

export const thoughtMemory = {
  of(gameId: string): ThoughtKept {
    const held = kept.get(gameId);
    if (held || typeof window === 'undefined') return held ?? EMPTY;
    const first = stored(gameId);
    kept.set(gameId, first);
    return first;
  },
  change(gameId: string, patch: Partial<ThoughtKept>): void {
    const next = { ...thoughtMemory.of(gameId), ...patch };
    kept.set(gameId, next);
    if (KEPT_FIELDS.some((f) => f in patch)) keep(gameId, next);
    for (const cb of listeners) cb();
  },
  /** A room hands its listed records over: they replace any kept ones, the owner's words stay, and the composer opens. */
  handOver(gameId: string, handed: Omit<Handed, 'out'>): void {
    thoughtMemory.change(gameId, { text: ownWords(thoughtMemory.of(gameId)), said: null, records: { ...handed, out: new Set() }, other: null, kind: null, asked: true, error: null });
  },
  /** The record page on screen says which record it is; `null` when it is left. */
  look(gameId: string, target: RecordTarget | null): void {
    if (target) looking.set(gameId, target); else looking.delete(gameId);
  },
  /** `target` left the screen; another that has taken its place stays. */
  unlook(gameId: string, target: RecordTarget): void {
    if (looking.get(gameId) === target) looking.delete(gameId);
  },
  /**
   * The composer is about to open over a record: the thought is about that record. A list the owner took and has not
   * sent is kept beside it as the other choice, never dropped. The owner's words stay; what a page said of another record goes.
   */
  attachOpen(gameId: string): void {
    const t = looking.get(gameId);
    const k = thoughtMemory.of(gameId);
    if (!t || !k.canHand || k.sending) return;
    const step = stepShown(t.steps);
    const part = partShown(t.parts ?? []);
    const records: Handed = {
      room: t.room, roomName: t.roomName, items: [{ id: t.id, name: t.name, open: t.open }], out: new Set(),
      from: 'page', ...(t.page ? { page: t.page } : {}), ...(step ? { step } : {}), ...(part ? { part } : {}), ...(t.lore ? { lore: t.lore } : {}),
    };
    const same = k.records?.room === t.room && k.records.items.length === 1 && k.records.items[0].id === t.id;
    const list = [k.records, k.other].find((h) => h && h.from !== 'page' && !(h.items.length === 1 && h.items[0].id === t.id)) ?? null;
    // A page that says nothing leaves what another page said of this same record; a sentence of another record goes.
    const own = ownWords(k), before = same && k.text === k.said ? k.said : null;
    const said = own.trim() ? null : t.says ? `${t.says.trim()} ` : before;
    thoughtMemory.change(gameId, { text: said ?? own, said, records, other: list, error: null, ...(same ? {} : { kind: null }) });
  },
  /** The button on a record's page: attach the record and open the composer. */
  tell(gameId: string): void {
    thoughtMemory.attachOpen(gameId);
    thoughtMemory.change(gameId, { asked: true });
  },
  /** `true` = recorded. A second press while one is on its way sends nothing. */
  async send(gameId: string, kind: ThoughtKind): Promise<boolean> {
    const { text, worker, sending, records } = thoughtMemory.of(gameId);
    const chosen = records ? chosenOf(records) : [];
    if (sending || !text.trim() || (records && (!chosen.length || chosen.length > THOUGHT_RECORDS_MAX))) return false;
    thoughtMemory.change(gameId, { sending: true, error: null, sent: null });
    const handed = records && {
      room: records.room, ...(records.filter ? { filter: records.filter } : {}),
      items: chosen.map((i) => ({ id: i.id, ...(i.name ? { name: i.name.slice(0, 200) } : {}) })),
      ...(records.page && chosen.length === 1 ? { page: records.page } : {}),
      ...(records.step && chosen.length === 1 ? { step: records.step.slug } : {}),
      ...(records.part && chosen.length === 1 ? { part: records.part } : {}),
    };
    const r = await sendNewThought(gameId, { kind, text: text.trim(), worker, ...(handed ? { records: handed } : {}) });
    // The door changed the game, or may have when its reply was lost: what the page holds of it is read again.
    if (r.ok || r.error === THOUGHT_UNANSWERED) invalidateFloor(gameId);
    // A list that waited beside the sent record is still unsent: it is the choice again.
    const waiting = thoughtMemory.of(gameId).other;
    const left = waiting && waiting.from !== 'page' ? waiting : null;
    thoughtMemory.change(gameId, r.ok ? { sending: false, text: '', said: null, kind: null, records: left, other: null, sent: { ...r.data, worker } } : { sending: false, error: r.error });
    return r.ok;
  },
  /** The page goes away and comes back: only what the tab keeps is left (tests). */
  reload(): void { kept.clear(); looking.clear(); for (const cb of listeners) cb(); },
  /** Everything, for every game (tests: one visit per test). */
  forget(): void { for (const id of kept.keys()) writeTab(STORE + id, null); thoughtMemory.reload(); },
};

/** Whether a composer is on the page and can write to this game; typing in it re-renders nobody who only asks this. */
export function useCanHand(gameId: string): boolean {
  return useSyncExternalStore(subscribe, () => thoughtMemory.of(gameId).canHand, () => false);
}

export function useThoughtMemory(gameId: string): ThoughtKept {
  return useSyncExternalStore(subscribe, () => thoughtMemory.of(gameId), () => EMPTY);
}
