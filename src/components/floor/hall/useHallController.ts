'use client';

/**
 * The Hall's state and moves (prototype `hall.js` `render` / `jump` / `step` / `pick` / `confirm` / `keys` /
 * `respond`): the view (section, filter, category, search, selected matter) and its back stack, the drafts, the open
 * dialog and compare, and every key of the `hall` scope, through the keymap registry. The deep link (`item`) opens a
 * matter; the owner's own moves report the selection back through `onSelect`.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FloorHall, FloorL0 } from '@/lib/floor/types';
import type { HallKind } from '@/lib/floor/url';
import { UI_TIMEOUTS } from '@/lib/constants';
import { buildDocket, pendingDecisions, queueOf, recordedNow, type Entry } from './docket';
import { DEFAULT_VIEW, HALL_TABS, railOf, tabsOf, type HallTab, type HallView } from './queue';
import { draftOf, finalPlan, isPlainAnswer, isReadOnly, newDraft, type Draft } from './reply';
import type { HallWrite } from '@/lib/floor/hallWrites';
import { compareItems, openCompare } from './compare';
import type { CompareState } from './MatchCompare';
import type { HallSession } from './useHall';
import { hallMemory, useHallMemory } from './hallMemory';
import { useArrived } from './arrived';
import { isMatter, onePaneNow } from './onePane';
import { count } from './format';
import { isThought, thoughtSeen } from './thoughtModel';
import { markOf, openRound, toggleVoiceMark } from './voiceReply';
import { CAST_UNHEARD, heardVoices } from '@/components/voice/castingRule';
import { finishable, keyMark } from './finish';

export type HallDialogKind = 'record' | 'brief' | 'agents' | 'session' | 'keys' | 'match' | 'edit' | 'rechecks' | 'leave';
export interface HallItem { kind: HallKind; id: string }

const HISTORY_CAP = 40;
const clockNow = () => Date.now();
const tabFor = (e: Entry, tabs: HallTab[]): HallTab => {
  const want: HallTab = e.kind === 'voice' ? 'voices' : e.kind === 'op' ? 'ops' : 'decisions';
  return tabs.includes(want) ? want : 'queue';
};

export function useHallController(hall: FloorHall, l0: FloorL0 | null, item: HallItem | undefined, onSelect: (i: HallItem | null) => void, session: HallSession) {
  const d = useMemo(() => buildDocket(hall, l0), [hall, l0]);
  const { log } = session;
  const { done, doneSet, decided } = useMemo(() => {
    const now = recordedNow(d, log.filter((l) => l.status === 'recorded' && !l.stays));
    return {
      done: new Map([...now].map(([id, l]) => [id, l.action] as const)), doneSet: new Set(now.keys()),
      decided: new Set([...now].filter(([, l]) => l.decides).map(([id]) => id)),
    };
  }, [d, log]);
  const [view, setView] = useState<HallView>(DEFAULT_VIEW);
  const [history, setHistory] = useState<HallView[]>([]);
  const { drafts } = useHallMemory(hall.gameId);
  /** `of`: the item an editor was opened on; it keeps its words also when that item leaves the Hall. */
  const [dialog, setDialog] = useState<{ kind: HallDialogKind; variantId?: string; proposal?: boolean; of?: Entry } | null>(null);
  const [compare, setCompare] = useState<CompareState>({ left: '', right: '', pair: false, wipe: false });
  const [listening, setListening] = useState('');

  const tabs = tabsOf(d, doneSet);
  const tabIds = tabs.map((t) => t.id);
  const queue = queueOf(d, doneSet);
  const { news, look, markAll } = useArrived(hall.gameId, queue);
  const rail = railOf(d, view, doneSet, news);
  // The item on the page stays until the owner leaves it: a refresh that brings a more urgent one, or takes this one out
  // of the view, must not put another item under the owner's note and Enter.
  const held = view.id && (!done.has(view.id) || drafts[view.id]?.again) ? d.byId.get(view.id) : undefined;
  /** A link to an item the Hall did not have when it was followed; it opens when a read brings it. */
  const [linked, setLinked] = useState<HallItem | null>(null);
  // Nor when the named item is not there at all. One the owner answered and the agent cleared away is moved on from.
  const byLink = !!linked && linked.id === view.id;
  const gone = !!view.id && !d.byId.has(view.id) && (byLink || !log.some((l) => l.entryId === view.id && (l.status === 'recorded' || l.status === 'sending')));
  const active = gone ? undefined : rail.visible.find((e) => e.id === view.id) ?? held ?? rail.visible[0];
  // On a phone the first item of the list is not on the page before it is opened.
  look(onePaneNow() && !isMatter(item) ? undefined : active);
  /** The last item on the page, to say what kind of thing left. */
  const [last, setLast] = useState<HallItem | null>(null);
  if (active && last?.id !== active.id) setLast({ id: active.id, kind: active.urlKind });
  const missing = gone ? { id: view.id, linked: byLink, kind: byLink ? linked.kind : last?.id === view.id ? last.kind : 'decision' as const } : null;
  // A window on the item closes with it; the editor stays, its words are not saved yet.
  if (gone && dialog && (dialog.kind === 'record' || dialog.kind === 'brief' || dialog.kind === 'match')) setDialog(null);
  // The first of two presses, held only while this matter stays on the page.
  const [armed, setArmed] = useState('');
  if (armed && armed !== active?.id) setArmed('');
  const q = active ? { ...(drafts[active.id] ?? newDraft(active)), ...(armed === active.id ? { armed: true } : {}) } : null;
  const plan = active && q ? finalPlan(active, q) : null;
  /** What this session recorded on the item, unless the owner is answering it again. */
  const recorded = active && !q?.again ? done.get(active.id) : undefined;

  /* The deep link opens its matter (adjusting state during render, the React pattern for "props changed"). */
  const itemKey = item ? `${item.kind}:${item.id}` : '';
  const idOf = (i: HallItem) => (i.kind === 'exploration' ? hall.explorations.find((x) => x.id === i.id)?.decisionId ?? i.id : i.id);
  const [seen, setSeen] = useState<string | null>(null);
  /** The view of an address that names no item, kept while a link from outside (Find) shows another: Back restores it. */
  const [bare, setBare] = useState<HallView | null>(null);
  if (seen !== itemKey) {
    setSeen(itemKey);
    if (seen === '' && itemKey) setBare(view);
    if (!itemKey && seen && bare) { setView(bare); setBare(null); }
    else if (item?.kind === 'section' && item.id === 'agents') {
      // The plan's "working agents" figure opens the Hall with its agent activity.
      setDialog({ kind: 'agents' });
    } else if (item?.kind === 'section') {
      const tab = (HALL_TABS as readonly string[]).includes(item.id) ? item.id as HallTab : 'queue';
      setView({ ...DEFAULT_VIEW, tab: tabIds.includes(tab) ? tab : 'queue' });
    } else if (item) {
      const e = d.byId.get(idOf(item));
      setLinked(e ? null : item);
      if (e && !rail.visible.includes(e)) setView({ ...DEFAULT_VIEW, tab: tabFor(e, tabIds), id: e.id });
      else if (e) setView((v) => ({ ...v, id: e.id }));
      else setView({ ...DEFAULT_VIEW, id: item.id });
    }
  } else if (linked && view.id !== linked.id) setLinked(null); // the owner moved on
  else if (linked && d.byId.has(idOf(linked))) {
    const e = d.byId.get(idOf(linked))!;
    setLinked(null);
    setView(rail.visible.includes(e) ? { ...view, id: e.id } : { ...DEFAULT_VIEW, tab: tabFor(e, tabIds), id: e.id });
  } else if (active && view.id !== active.id) setView((v) => ({ ...v, id: active.id }));

  /** Counts the owner's own moves, so a write that lands later knows whether they are still where they sent it. */
  const moves = useRef(0);

  const report = (e: Entry | undefined) => {
    const next = e ? `${e.urlKind}:${e.id}` : '';
    setSeen(next);
    onSelect(e ? { kind: e.urlKind, id: e.id } : null);
  };
  const select = (id: string) => {
    moves.current++;
    setView((v) => ({ ...v, id }));
    report(d.byId.get(id));
  };
  const patchView = (patch: Partial<HallView>) => { moves.current++; setView((v) => ({ ...v, ...patch })); };
  const selectTab = (tab: HallTab) => {
    moves.current++;
    setDialog(null);
    setHistory([]);
    setView({ ...DEFAULT_VIEW, tab });
    setSeen(`section:${tab}`);
    onSelect({ kind: 'section', id: tab });
  };
  const step = (n: number) => {
    const { visible } = rail;
    if (!active) { if (gone && visible.length) select(visible[n > 0 ? 0 : visible.length - 1].id); return; }
    // The last item of the view, taken out of it by a refresh: leaving it shows the empty view.
    if (!visible.length) { patchView({ id: '' }); return; }
    const i = visible.indexOf(active);
    select(visible[i < 0 ? (n > 0 ? 0 : visible.length - 1) : (i + n + visible.length) % visible.length].id);
  };
  const jump = (id: string) => {
    const e = d.byId.get(id);
    if (!e) return;
    moves.current++;
    setDialog(null);
    setHistory((h) => [...h, view].slice(-HISTORY_CAP));
    if (rail.visible.includes(e)) setView((v) => ({ ...v, id }));
    else setView({ ...DEFAULT_VIEW, tab: tabFor(e, tabIds), id });
    report(e);
  };
  const back = () => {
    const prev = history.at(-1);
    if (!prev) return;
    moves.current++;
    setHistory((h) => h.slice(0, -1));
    setView(prev);
    report(prev.id ? d.byId.get(prev.id) : undefined);
  };

  const update = (patch: Partial<Draft>, of: Entry | undefined = active) => {
    if (!of) return;
    setArmed('');
    hallMemory.change(hall.gameId, (k) => ({ ...k, drafts: { ...k.drafts, [of.id]: { ...(k.drafts[of.id] ?? newDraft(of)), ...patch } } }));
  };
  const pick = (id: string) => {
    if (!active || !q) return;
    if (recorded || (active.answered && !q.again)) { session.flash('Already recorded. Press Answer again to change it.'); return; }
    // Choosing a voice casts it (or takes that back); the other verdicts are beside it.
    if (active.kind === 'voice') {
      const round = openRound(active), take = round?.takes.find((t) => t.id === id);
      if (take && markOf(q, take) !== 'cast' && !heardVoices(round?.id ?? '').includes(id)) { session.flash(`${CAST_UNHEARD}. Then it can be cast.`); return; }
      update({ marks: toggleVoiceMark(active, q, id, 'cast') });
      return;
    }
    const marks = { ...q.marks }, off = q.mode === 'pick' && q.pick === id;
    // A picked option is not a dropped one: the drop goes, also one recorded before.
    const recordedDrop = active.variants.find((v) => v.id === id)?.verdict === 'drop';
    if (!off && (marks[id] ?? (recordedDrop ? 'drop' : '')) === 'drop') { if (recordedDrop) marks[id] = 'none'; else delete marks[id]; }
    update({ pick: off ? '' : id, mode: off ? newDraft(active).mode : 'pick', marks });
  };

  /** Keep or drop from the keyboard: the option in focus, else the chosen one. */
  const mark = (kind: 'keep' | 'drop', focusedId?: string) => {
    if (!active || !q || !active.exploration) return;
    if (recorded || (active.answered && !q.again)) { session.flash('Already recorded. Press Answer again to change it.'); return; }
    const v = active.variants.find((b) => b.id === (focusedId ?? q.pick));
    if (!v) { session.flash(`Choose an option (1-9) first, then ${kind === 'keep' ? 'Y keeps' : 'X drops'} it.`); return; }
    update(keyMark(v, q, kind));
  };

  /** Turns the reply to finishing with what was kept; Enter then sends it. */
  const finish = () => {
    if (!active || !q) return;
    if (recorded || (active.answered && !q.again)) { session.flash('Already recorded. Press Answer again to change it.'); return; }
    if (!finishable(active, q)) { session.flash('Keep two or more options, with none chosen, to finish with them.'); return; }
    update({ mode: 'kept' });
  };

  /** Opens a recorded item for another answer: a settled one takes the owner's words, the others the same choices. */
  const again = () => { if (active) update({ again: true, mode: active.decision?.settled ? 'own' : newDraft(active).mode }); };

  /** When a recorded write last brought up the next item by itself. */
  const brought = useRef({ id: '', at: 0 });
  // The agent replaced the draft while it was on the page: say so, and do not take an Enter meant for the old words.
  const waitingDraft = draftOf(active?.decision) ?? thoughtSeen(active), activeId = active?.id ?? '';
  const read = useRef({ id: '', draft: waitingDraft });
  const onThought = !!active && isThought(active);
  const { flash } = session;
  // In the same step as the new words: a key pressed between them and a later effect would confirm what nobody read.
  useLayoutEffect(() => {
    const was = read.current;
    read.current = { id: activeId, draft: waitingDraft };
    if (was.id !== activeId || !was.draft || !waitingDraft || was.draft === waitingDraft) return;
    brought.current = { id: activeId, at: clockNow() };
    flash(onThought ? 'This thought changed while you were reading. Read it again before you confirm.' : 'The agent changed this draft. Read it again before you confirm.');
  }, [activeId, waitingDraft, onThought, flash]);
  // A named item that arrives by itself takes no Enter meant for the message that stood there.
  const awaited = useRef<number | null>(null);
  useEffect(() => {
    if (gone) { awaited.current ??= moves.current; return; }
    if (awaited.current === moves.current && activeId) brought.current = { id: activeId, at: clockNow() };
    awaited.current = null;
  }, [gone, activeId]);
  const confirm = async () => {
    if (!active || !plan || !q || recorded || isReadOnly(active, q) || session.sending) return;
    // The second click of a double click was meant for the item before: this one was not read yet.
    if (brought.current.id === active.id && clockNow() - brought.current.at < UI_TIMEOUTS.arrivalGuard) return;
    if (plan.arm) {
      const { armed: arms, ...patch } = plan.arm;
      if (Object.keys(patch).length) update(patch);
      if (arms) setArmed(active.id);
      // A double click is one press.
      brought.current = { id: active.id, at: clockNow() };
      return;
    }
    if (!plan.valid || !plan.write) { session.flash(plan.says); return; }
    const next = rail.visible[(rail.visible.indexOf(active) + 1) % rail.visible.length];
    const from = moves.current;
    setArmed('');
    const ok = await session.send(active.id, active.name, plan.label, plan.write);
    // Marks alone ask nothing of the agent and decide nothing: the question stays on the owner's list.
    if (ok && marksOnly(plan.write)) hallMemory.change(hall.gameId, (k) => ({ ...k, log: k.log.map((l, i) => (i ? l : { ...l, stays: true })) }));
    // A warning is read on the matter it is about, and a pick leaves the part to approve.
    if (hallMemory.of(hall.gameId).log[0]?.stays) return;
    if (ok && next && next !== active && moves.current === from) { brought.current = { id: next.id, at: clockNow() }; select(next.id); }
  };

  /** The same choice for several items the owner was shown, one write for each, one after the other. */
  const sendEach = async (list: readonly Entry[], choice: string, noun: string, became: string) => {
    if (session.sending || !list.length) return;
    let sent = 0;
    for (const e of list) {
      const p = finalPlan(e, { ...newDraft(e), pick: choice });
      if (p.write && await session.send(e.id, e.name, p.label, p.write)) sent += 1;
      // A door that stops answering would hold every later request for the full wait.
      else if (hallMemory.of(hall.gameId).log[0]?.status === 'unanswered') break;
    }
    session.flash(sent === list.length ? `${count(sent, noun)} ${became}` : `${sent} of ${count(list.length, noun)} ${became}. The session log says why the others were not.`);
  };
  /** The stale reviews the owner has not answered. */
  const stale = d.ops.filter((e) => e.stale && e.waiting && !done.has(e.id));
  const recheckAll = () => sendEach(stale, 'recheck', 'recheck', 'requested');
  /** The questions of the list that nobody drafted and the owner has not begun to answer. */
  const undrafted = view.tab === 'queue' && !view.search ? rail.visible.filter((e) => isPlainAnswer(e) && !drafts[e.id]?.note.trim() && !drafts[e.id]?.pick) : [];
  const leaveAll = (ids: ReadonlySet<string>) => sendEach(undrafted.filter((e) => ids.has(e.id)), 'agent', 'question', 'left to the agent');

  const items = active ? compareItems(active) : [];
  const openMatch = (focusId?: string, pair = false) => {
    if (!active || !q || !items.length) return;
    const s = openCompare(active, q, items, focusId, pair);
    setCompare(s);
    if (s.pair) update({ hold: s.left });
    setDialog({ kind: 'match' });
  };
  const pickFromMatch = (id: string) => {
    const it = items.find((x) => x.id === id);
    setDialog(null);
    if (it && it.round && q && it.round !== q.round) update({ round: it.round });
    if (q?.pick !== id || q?.mode !== 'pick') pick(id);
  };

  // A game with no decision source says so; never "0 pending decisions" (SCHEMA-HALL honesty rule 3).
  const pendingText = d.hasDecisionSource ? count(pendingDecisions(d, decided), 'pending decision') : 'No decision source';

  return {
    d, done, recorded, view, rail, active, missing, q, plan, tabs, drafts, dialog, setDialog, compare, setCompare, items, listening, setListening,
    history, pendingText, queueSize: queue.length, news, markSeen: () => { markAll(); patchView({ filter: 'all' }); },
    select, selectTab, patchView, step, jump, back, update, pick, mark, finish, again, confirm, stale, recheckAll, undrafted, leaveAll, openMatch, pickFromMatch,
  };
}

/** A Studio write that picks nothing, parks nothing and carries no words for the agent to act on. */
const marksOnly = (w: HallWrite) => w.door === 'studio/submit' && !w.body.pickVariantId && !w.body.finish && !w.body.override && !w.body.more && w.body.park === undefined && !w.body.note;

export type HallController = ReturnType<typeof useHallController>;
