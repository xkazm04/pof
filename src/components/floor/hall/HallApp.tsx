'use client';

/**
 * The Hall, Match Cut (port WP-U4; prototype `hall.js`, owner verdict "lets pick A/1"): everything waiting for the
 * owner, every decision a comparison. Header (sections with counts, working agents), the queue rail (grouped, `/`
 * search), the matter on the main surface (conflict, Studio round, casting, operation, question / draft), the fixed
 * reply bar that says what Enter will write, the shortcut strip and the session log. It replaces `/decide`.
 *
 * Reads only through `FloorSource`; writes only through `@/lib/floor/hallWrites` (the existing doors, human-gated);
 * keys only through the keymap registry. The shell renders it for `at = { layer: 'hall', item? }`; `onExit` returns
 * to the plan; `onOpen` opens a room or item on the plan.
 */
import { useCallback, useRef, type RefObject } from 'react';
import { sizedPicture } from '@/lib/floor/routes';
import type { FloorSource } from '../data/floorSource';
import type { HallKind } from '@/lib/floor/url';
import type { FloorHall, FloorL0 } from '@/lib/floor/types';
import type { PofTheme } from '@pof-std/contracts';
import { useArt, useClipClock, useHallData, useHallSession } from './useHall';
import { useHallController } from './useHallController';
import { useHallKeys } from './useHallKeys';
import { HallHeader } from './HallHeader';
import { HallRail } from './HallRail';
import { HallNotice, HallWork } from './HallWork';
import { HallFooter } from './HallFooter';
import { MatchCompare } from './MatchCompare';
import { AgentsDialog, BriefDialog, EditDialog, LeaveDialog, RechecksDialog, RecordDialog, SessionDialog, ShortcutsDialog } from './HallDialogs';
import type { Entry } from './docket';
import type { MatterProps } from './parts';
import { isPlainAnswer, newDraft } from './reply';
import { isThought } from './thoughtModel';
import { useGone, type HallReads } from './useGone';
import { GoneMatter } from './GoneMatter';
import { HoleLine, holesSaid, LORE_UNREAD } from './HoleLine';
import { TakeLine, takesSaid } from './TakeLine';
import { SlowRead } from '../shell/SlowRead';
import { useFloorKeys } from '../keys';
import { ClosingBoundary } from '../shell/held';
import { StartPoof, notAnswering } from '../shared/StartPoof';
import { paneOf, usePane } from './onePane';
import css from './HallApp.module.css';
import ui from './ui.module.css';

export interface HallAppProps {
  source: FloorSource;
  gameId: string;
  item?: { kind: HallKind; id: string };
  onSelect: (item: { kind: HallKind; id: string } | null) => void;
  onExit: () => void;
  onOpen: (room: string, kind?: string, key?: string) => void;
  /** Optional (added by WP-U4): symbol art by key from the shell, which owns the theme switch. Without it the Hall
   * follows the floor root's `data-floor-theme` and the game theme's art set. */
  artUrl?: (key: string) => string;
}

export default function HallApp(props: HallAppProps) {
  const { source, gameId } = props;
  const root = useRef<HTMLDivElement>(null);
  const { read, retry, reads } = useHallData(source, gameId);
  const art = useArt(root, source, gameId, read.kind === 'ok' ? read.theme : null, props.artUrl);
  return (
    <div ref={root} className={css.root} data-testid="floor-hall" data-item={props.item ? `${props.item.kind}:${props.item.id}` : ''}>
      {read.kind === 'ok'
        ? <HallBody key={gameId} {...props} reads={reads} hall={read.hall} l0={read.l0} theme={read.theme} art={art} root={root} />
        : read.kind === 'loading' ? <><div className={css.status} role="status">Opening the Hall…</div><SlowRead what={gameId} /></>
          : <HallUnread message={read.message} onRetry={retry} onExit={props.onExit} />}
    </div>
  );
}

/** The first read failed: what the server said, a way to ask again, and Esc still leads back to the plan. */
function HallUnread({ message, onRetry, onExit }: { message: string; onRetry: () => void; onExit: () => void }) {
  useFloorKeys({ scopes: ['map', 'hall'] }, { 'hall.back': onExit });
  return (
    <div className={css.status}>
      <p role="alert">The Hall could not be read: {message}</p>
      {notAnswering(message) && <StartPoof />}
      <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onRetry}>Try again</button>
    </div>
  );
}

interface BodyProps extends HallAppProps {
  reads: HallReads; hall: FloorHall; l0: FloorL0 | null; theme: PofTheme | null; art: (key: string) => string; root: RefObject<HTMLDivElement | null>;
}

function HallBody({ source, gameId, item, onSelect, onExit, onOpen, reads, hall, l0, art, root }: BodyProps) {
  const session = useHallSession(gameId);
  const c = useHallController(hall, l0, item, onSelect, session);
  const gone = useGone(c.missing, reads);
  const clips = useClipClock(`${c.active?.id ?? ''}:${c.q?.round ?? 0}`, root);
  const search = useRef<HTMLInputElement>(null);
  const note = useRef<HTMLTextAreaElement>(null);
  // A served app URL (the Studio file route, the voice audio route) is used as is; a game path goes through the media route.
  const media = useCallback((path: string, w?: number) => (path.startsWith('/') ? (w ? sizedPicture(path, w) : path) : source.mediaUrl(gameId, path, w ? { w } : undefined)), [source, gameId]);
  const { setListening } = c;

  const playTake = useCallback((id: string) => {
    const host = root.current;
    if (!host || !id) return;
    setListening(id);
    for (const a of host.querySelectorAll('audio')) if (!a.closest(`[data-sample="${id.replace(/"/g, '')}"]`)) a.pause();
    const el = host.querySelector<HTMLAudioElement>(`[data-sample="${id.replace(/"/g, '')}"] audio`);
    if (el) void el.play().catch(() => undefined);
  }, [root, setListening]);

  const pane = usePane(root, paneOf(item, { active: !!c.active || !!c.missing, search: c.view.search }));
  const toList = pane === 'matter' ? () => onSelect(null) : undefined;
  useHallKeys({ c, clips, session, root, search, playTake, onExit, toList, listOnly: pane === 'list' });

  const picture = (e: Entry) => (e.pic ? { src: media(e.pic, 63), real: true } : { src: art(e.symbol), real: false });
  const e = c.active;
  const q = c.q;
  const p: MatterProps | null = e && q ? {
    e, d: c.d, q, recorded: c.recorded, warning: session.log.find((l) => l.entryId === e.id)?.warning, update: c.update, media, art, pick: c.pick, jump: c.jump,
    // Compare opens at the instant the clips reached (they pause there).
    openRoom: onOpen, compare: (focusId, pair) => { clips.toggle(false); c.openMatch(focusId, pair); }, record: () => c.setDialog({ kind: 'record' }), brief: () => c.setDialog({ kind: 'brief' }),
    edit: (variantId) => c.setDialog({ kind: 'edit', variantId, of: e }), clips, listening: c.listening, onListen: setListening, play: playTake,
  } : null;
  const backName = c.history.at(-1)?.id ? c.d.byId.get(c.history.at(-1)?.id ?? '')?.name ?? null : c.history.length ? 'the previous view' : null;
  const queueLeft = c.queueSize > 0;
  // Holes, unread lore and recordings are no items of the queue, so an empty queue must not read as "nothing waits for you".
  const lore = hall.holes?.waiting ? [holesSaid(hall.holes)] : hall.loreUnread ? [LORE_UNREAD] : [];
  const also = [...lore, ...(hall.takes ? [takesSaid(hall.takes)] : [])];
  const dlg = c.dialog;
  const edited = dlg?.kind === 'edit' && dlg.of ? c.d.byId.get(dlg.of.id) ?? dlg.of : null;
  const eq = edited ? c.drafts[edited.id] ?? newDraft(edited) : null;
  /** The reply bar is on the page: a notice stands above it. In a list or an empty queue it stands above the footer. */
  const replying = !!p && !!c.plan && pane !== 'list';

  return (
    <>
      <HallHeader hallArt={art('hall')} agentArt={art('agent')} pendingText={c.pendingText} tabs={c.tabs}
        active={c.view.search ? null : c.view.tab} working={hall.agents.measured.value}
        onTab={c.selectTab} onAgents={() => c.setDialog({ kind: 'agents' })} />
      {hall.holes || hall.loreUnread || hall.takes ? (
        <div className={css.alsoRow}>
          {hall.holes || hall.loreUnread ? <HoleLine holes={hall.holes} onOpen={onOpen} /> : null}
          {hall.takes ? <TakeLine takes={hall.takes} gameId={hall.gameId} /> : null}
        </div>
      ) : null}
      <HallRail docket={c.d} view={c.view} rail={c.rail} active={e} done={c.done} drafts={c.drafts} areas={hall.areas}
        searchRef={search} picture={picture} onView={c.patchView} onRow={c.select}
        onWithAgents={() => { c.selectTab('ops'); c.patchView({ filter: 'agent' }); }} onSession={() => c.setDialog({ kind: 'session' })}
        news={c.news} onSeen={c.markSeen} rechecks={c.stale.length} alsoWaits={also.length > 0} sending={session.sending} onRechecks={() => c.setDialog({ kind: 'rechecks' })}
        undrafted={c.undrafted.length} onLeave={() => c.setDialog({ kind: 'leave' })} />
      <HallWork readNode={source.netNode} p={p} gone={c.missing ? <GoneMatter kind={c.missing.kind} state={gone.state} draft={c.drafts[c.missing.id]} onList={toList} onAgain={gone.again} onQueue={() => c.selectTab('queue')} /> : null}
        plan={c.plan} index={e ? c.rail.visible.indexOf(e) : 0} total={c.rail.visible.length} back={backName} sending={session.sending} noteRef={note}
        empty={{
          title: c.view.search ? 'No matches in this game' : queueLeft ? 'No items in this view' : also.length ? 'Nothing else in your queue' : 'Your queue is clear',
          text: c.view.search ? 'Try a name, room or decision.' : !queueLeft && also.length ? `${also.join('. ')}. ${also.length > 1 ? 'The lines above lead' : 'The line above leads'} there.` : 'What you send from here is recorded at once; the session log lists it.',
          action: queueLeft ? 'Back to your queue' : 'View session', art: art(queueLeft ? 'vision' : 'hall'),
          handoff: !queueLeft && c.d.hasDecisionSource && !c.view.search
            ? { says: 'Moves the game to production and asks the agent to fill the rooms. Pressing it again changes nothing.', busy: session.sending }
            : undefined,
        }}
        onBack={c.back} onList={toList} onStep={c.step} onEmpty={() => (queueLeft ? c.selectTab('queue') : c.setDialog({ kind: 'session' }))}
        onHandoff={() => { void session.send('handoff', 'Hand-off', 'Hand off', { door: 'studio/handoff', says: 'Hand off to the agent.' }); }}
        onAgain={c.again} onNote={(n) => c.update({ note: n })} onMode={(m) => { c.update({ mode: m }); if (m !== 'kept') requestAnimationFrame(() => note.current?.focus()); }}
        onExpand={() => c.setDialog({ kind: 'edit', of: e })} onConfirm={() => { void c.confirm(); }} notice={replying ? session.notice : null} />
      <HallFooter voice={e?.kind === 'voice'} recorded={session.log.filter((l) => l.status === 'recorded').length}
        onPlan={onExit} onKeys={() => c.setDialog({ kind: 'keys' })} onSession={() => c.setDialog({ kind: 'session' })} />
      {session.notice && !replying ? <HallNotice text={session.notice} /> : null}

      {/* a dialog that throws is closed to the Hall; the next one opened is drawn from the start */}
      <ClosingBoundary key={dlg?.kind ?? ''} onClose={() => c.setDialog(null)}>
      {dlg?.kind === 'record' && e ? <RecordDialog e={e} d={c.d} hall={hall} onJump={c.jump} onClose={() => c.setDialog(null)} /> : null}
      {dlg?.kind === 'brief' && e && q ? <BriefDialog e={e} q={q} onRecord={() => c.setDialog({ kind: 'record' })} onClose={() => c.setDialog(null)} /> : null}
      {dlg?.kind === 'agents' ? <AgentsDialog hall={hall} d={c.d} agentArt={art('agent')} onJump={c.jump} onClose={() => c.setDialog(null)} /> : null}
      {dlg?.kind === 'session' ? <SessionDialog log={session.log} title={hall.game.title} has={(id) => c.d.byId.has(id)} onJump={c.jump} onClose={() => c.setDialog(null)} /> : null}
      {dlg?.kind === 'rechecks' ? <RechecksDialog items={c.stale} onSend={() => { c.setDialog(null); void c.recheckAll(); }} onClose={() => c.setDialog(null)} /> : null}
      {dlg?.kind === 'leave' ? <LeaveDialog items={c.undrafted} onSend={(ids) => { c.setDialog(null); void c.leaveAll(ids); }} onClose={() => c.setDialog(null)} /> : null}
      {dlg?.kind === 'keys' ? <ShortcutsDialog onClose={() => c.setDialog(null)} /> : null}
      {dlg?.kind === 'edit' && edited && eq ? (
        <EditDialog
          title={dlg.variantId ? `Note on ${edited.variants.find((v) => v.id === dlg.variantId)?.ref ?? ''}` : isThought(edited) ? 'What should change' : eq.mode === 'own' || isPlainAnswer(edited) ? 'Your answer' : 'Your direction'}
          initial={dlg.variantId ? eq.notes[dlg.variantId] ?? '' : eq.note} saveLabel="Keep draft"
          onSave={(text) => { c.update(dlg.variantId ? { notes: { ...eq.notes, [dlg.variantId]: text.trim() } } : { note: text }, edited); c.setDialog(null); }}
          onClose={() => c.setDialog(null)} />
      ) : null}
      {dlg?.kind === 'match' && e && q ? (
        <MatchCompare title={e.name} items={c.items} state={c.compare} picked={q.mode === 'pick' ? q.pick : ''} notes={e.choices.length ? undefined : q.notes}
          clips={clips} media={media} onState={c.setCompare} onPick={c.pickFromMatch}
          onNote={e.choices.length ? undefined : (id, n) => c.update({ notes: { ...q.notes, [id]: n } })} onClose={() => c.setDialog(null)} />
      ) : null}
      </ClosingBoundary>
    </>
  );
}
