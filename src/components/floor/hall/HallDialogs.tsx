/**
 * The Hall's dialogs (prototype `hall.js` `record` / `brief` / `agents` / `session` / `edit` / `help`): the record of
 * a matter with its sources, a round's brief, agent activity (measured; demo only labelled), the session log of what
 * the doors recorded, the note editor, and the shortcuts.
 */
import { useState } from 'react';
import type { FloorHall } from '@/lib/floor/types';
import { requestWord, type Docket, type Entry, type Recorded } from './docket';
import { draftOf, type Draft } from './reply';
import { HallDialog, Fold, DialogEntry } from './HallDialog';
import { Related } from './parts';
import { Prose } from './Prose';
import { Deps } from './DecisionMatter';
import { cap, count, hallDate } from './format';
import { liveKeys, shortcutsFor } from '../keys';
import { at, atStr } from './json';
import css from './Dialog.module.css';
import ui from './ui.module.css';
import { PickStamp } from '@/components/floor/provenance/PickStamp';

export interface LogEntry extends Recorded {
  key: number; name: string; says: string;
  status: 'sending' | 'recorded' | 'refused' | 'unanswered'; result?: string;
  /** What did not work beside a recorded write. */
  warning?: string;
  /** The matter is still the owner's: it does not leave their list. */
  stays?: boolean;
}

export function RecordDialog({ e, d, hall, onJump, onClose }: { e: Entry; d: Docket; hall: FloorHall; onJump: (id: string) => void; onClose: () => void }) {
  const raw = e.decision ?? e.voice ?? e.op;
  const src = [...(raw?.src ?? []), ...(e.exploration?.src ?? [])];
  const dec = e.decision;
  const ex = e.exploration;
  const reqs = ex?.requests ?? [];
  // Several kept: the recorded sentence may be cut, so the record lists every one.
  const kept = e.variants.filter((v) => v.picked);
  return (
    <HallDialog title={`${e.name} · Record`} onClose={onClose} testId="hall-record">
      {dec ? (
        <div className={ui.rounded}>
          {dec.answer ? <><strong>{draftOf(dec) ? 'Recorded answer' : dec.stateLabel}</strong> <PickStamp who={dec.answeredBy} when={dec.answeredAt ? hallDate(dec.answeredAt) : undefined} /><p>{dec.answer}</p></> : null}
          {kept.length > 1 ? <><strong>Kept · {kept.length}</strong><ul>{kept.map((v) => <li key={v.id}>{v.ref} · {v.summary}</li>)}</ul></> : null}
          {draftOf(dec) ? <><strong>Proposed draft</strong><p>{draftOf(dec)}</p></> : dec.answer ? null : dec.reason ? <><strong>{dec.stateLabel}</strong><p>{dec.reason}</p></> : 'No recorded answer.'}
        </div>
      ) : null}
      {e.op ? (
        <>
          <DialogEntry title={e.op.title} meta={hallDate(e.op.at, true)}><Prose text={e.op.detail} /></DialogEntry>
          {e.op.settledAt ? <DialogEntry title={cap(e.op.status)} meta={hallDate(e.op.settledAt, true)}><Prose text={atStr(e.op, 'agentReply') ?? atStr(e.op, 'settledNote')} /></DialogEntry> : null}
        </>
      ) : null}
      {e.voice ? (
        <>
          <DialogEntry title={atStr(e.voice, 'stateMeaning') ?? e.state}><Prose text={e.voice.role} /></DialogEntry>
          {at(e.voice, 'cast') ? <DialogEntry title={atStr(at(e.voice, 'cast'), 'label') ?? 'Cast'} meta={`Cast · ${hallDate(atStr(at(e.voice, 'cast'), 'at'), true)}`}><Prose text={atStr(at(e.voice, 'cast'), 'description')} /></DialogEntry> : null}
          {e.voiceRounds.map((r) => (
            <Fold key={r.n} title={`Round ${r.n} · ${r.status}`}>
              <DialogEntry title="Brief" meta={hallDate(r.createdAt, true)}><Prose text={r.brief} /></DialogEntry>
              {r.takes.map((t) => <DialogEntry key={t.id} title={t.label} meta={t.verdict}><Prose text={t.note ?? t.description} /></DialogEntry>)}
            </Fold>
          ))}
        </>
      ) : null}
      {ex ? (
        <Fold title={`Notes & replies · ${count(reqs.length, 'request')}`} open>
          {reqs.map((z) => (
            <DialogEntry key={z.id} title={`Request · ${requestWord(z.state)}`} meta={hallDate(z.createdAt, true)}>
              <Prose text={z.direction} />
              {z.agentReply ? <><strong>Agent reply · {hallDate(z.settledAt, true)}</strong><Prose text={z.agentReply} /></> : null}
            </DialogEntry>
          ))}
        </Fold>
      ) : null}
      {dec ? (
        <>
          <Related label="Delivery & work" items={d.ops.filter((o) => o.linkedId === e.id || o.otherId === e.id)} onJump={onJump} />
          <Deps e={e} d={d} jump={onJump} />
          <Fold title={`History · ${dec.history.length}`} open>
            {[...dec.history].reverse().map((h, i) => <DialogEntry key={i} title={h.what ?? h.kind} meta={`${h.who} · ${hallDate(h.at, true)}`} />)}
          </Fold>
          <DialogEntry title={dec.dimension}><Prose text={dec.question} /><p>{dec.stateBasis}</p></DialogEntry>
        </>
      ) : null}
      <Related label="Linked decisions" items={[e.linkedId ? d.byId.get(e.linkedId) : undefined, e.otherId ? d.byId.get(e.otherId) : undefined]} onJump={onJump} />
      <Fold title={`Sources · ${src.length}`}>
        {src.map((k) => <DialogEntry key={k} title={k}>{hall.sources[k] ? <p>{atStr(hall.sources[k], 'ref')}</p> : <p>Not described in this read model.</p>}</DialogEntry>)}
      </Fold>
    </HallDialog>
  );
}

export function BriefDialog({ e, q, onRecord, onClose }: { e: Entry; q: Draft; onRecord: () => void; onClose: () => void }) {
  const rd = e.rounds.find((r) => r.n === q.round) ?? e.rounds.at(-1);
  if (!rd) return null;
  return (
    <HallDialog title={`Round ${rd.n} · ${rd.blind && rd.by === 'council' ? 'Blind council' : cap(rd.by)}`} onClose={onClose}>
      <DialogEntry title="Brief" meta={hallDate(rd.createdAt, true)}><Prose text={rd.direction ?? 'No brief recorded.'} /></DialogEntry>
      {rd.blind && rd.variants.every((v) => !v.maker) ? <p>Who made each option is hidden until you pick.</p> : null}
      {rd.variants.map((v) => <DialogEntry key={v.id} title={v.ref} meta={v.maker}><Prose text={v.summary} />{v.ownerNote ? <p>{v.ownerNote}</p> : null}</DialogEntry>)}
      <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onRecord}>See full record</button>
    </HallDialog>
  );
}

export function AgentsDialog({ hall, d, agentArt, onJump, onClose }: { hall: FloorHall; d: Docket; agentArt: string; onJump: (id: string) => void; onClose: () => void }) {
  const live = hall.agents.measured;
  return (
    <HallDialog title="Agent activity" onClose={onClose}>
      <div className={css.agenthero}>
        {/* eslint-disable-next-line @next/next/no-img-element -- theme art served as a file */}
        <img src={agentArt} alt="" />
        <div><h3>{count(live.value, 'agent')} working</h3><span className={ui.by}>Measured {live.at ? `on ${hallDate(live.at)}` : ''}</span></div>
      </div>
      <Related label={`With agents · ${d.agentOps.length}`} items={d.agentOps} onJump={onJump} />
      {!d.agentOps.length ? <p>No open operations assigned to agents.</p> : null}
      <Related label="Work history" items={d.ops.filter((x) => x.op?.kind === 'work-run')} onJump={onJump} />
      {hall.agents.demo.length ? (
        <Fold title="Demo agents · illustrative only">
          {hall.agents.demo.map((z) => <DialogEntry key={z.id} title={`Demo · ${z.role} · ${z.agent}`} meta={`${z.minutes} min`}><p>{z.task}</p></DialogEntry>)}
        </Fold>
      ) : null}
      <Fold title="Measurement"><p>{live.source}</p></Fold>
    </HallDialog>
  );
}

/** What "Request rechecks" is about to send, before it is sent: one request for each stale review. */
/**
 * Several questions nobody drafted, left to the agent with one press. Ticked at first: what an agent works out or drafts
 * anyway (`who`) and rests on nothing unsettled. A question that arrives while the list is open is never ticked.
 */
export function LeaveDialog({ items, onSend, onClose }: { items: readonly Entry[]; onSend: (ids: ReadonlySet<string>) => void; onClose: () => void }) {
  // Ticked at first is only what nobody put to the owner: what the agent asked, or blocked, came to them for a reason.
  const [on, setOn] = useState<ReadonlySet<string>>(() => new Set(items.filter((e) => e.decision?.state === 'open' && e.decision.who !== 'ask' && !e.decision.blockedBy.length).map((e) => e.id)));
  const flip = (id: string) => { const next = new Set(on); if (!next.delete(id)) next.add(id); setOn(next); };
  const n = items.filter((e) => on.has(e.id)).length;
  const why = (e: Entry) => (e.decision?.state === 'asked' ? 'The agent asks you this' : e.decision?.state === 'blocked' ? `Blocked${e.decision.reason ? `: ${e.decision.reason}` : ''}`
    : e.decision?.blockedBy.length ? 'Depends on an unsettled decision' : e.decision?.who === 'ask' ? 'Usually yours to answer' : e.sub);
  return (
    <HallDialog title="Leave open questions to the agent" onClose={onClose} testId="hall-leave-confirm">
      <p>The agent works out an answer to each ticked question and records it as its own. You can change any of them later; what no agent takes up in time comes back to you.</p>
      <ul className={`${ui.rounded} ${css.ticks}`}>
        {items.map((e) => (
          <li key={e.id}><label><input type="checkbox" checked={on.has(e.id)} onChange={() => flip(e.id)} /><span><strong>{e.name}</strong> · {why(e)}</span></label></li>
        ))}
      </ul>
      <div className={ui.between}>
        <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onClose}>Cancel</button>
        <button type="button" className={`${ui.btn} ${ui.primary}`} data-testid="hall-leave-send" disabled={!n} onClick={() => onSend(on)}>Leave {n} to the agent</button>
      </div>
    </HallDialog>
  );
}

export function RechecksDialog({ items, onSend, onClose }: { items: readonly Entry[]; onSend: () => void; onClose: () => void }) {
  return (
    <HallDialog title="Request rechecks" onClose={onClose} testId="hall-rechecks-confirm">
      <p>The agent is asked for a fresh result on each of these. The failed results stay on record.</p>
      <ul className={ui.rounded}>{items.map((e) => <li key={e.id}><strong>{e.name}</strong> · {e.sub}</li>)}</ul>
      <div className={ui.between}>
        <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onClose}>Cancel</button>
        <button type="button" className={`${ui.btn} ${ui.primary}`} data-testid="hall-rechecks-send" disabled={!items.length} onClick={onSend}>Request {count(items.length, 'recheck')}</button>
      </div>
    </HallDialog>
  );
}

/** `has`: whether the Hall still carries the record; the hand-off is an act on the whole game and has none. */
export function SessionDialog({ log, title, has, onJump, onClose }: { log: readonly LogEntry[]; title: string; has: (id: string) => boolean; onJump: (id: string) => void; onClose: () => void }) {
  return (
    <HallDialog title="This session" onClose={onClose} testId="hall-session">
      <p>What you sent from the Hall of {title} since the page opened. It is recorded at once and cannot be undone. To change an answer, open it and press Answer again.</p>
      {log.length ? log.map((l) => (
        <DialogEntry key={l.key} title={`${l.action} · ${l.name}`} meta={`${l.at.slice(11, 16)} UTC · ${l.status === 'recorded' ? 'Recorded' : l.status === 'refused' ? 'Refused' : l.status === 'unanswered' ? 'No reply' : 'Sending'}`}>
          <p>{l.says}</p>
          {l.result ? <p>{l.result}</p> : null}
          {has(l.entryId) ? <button type="button" className={`${ui.btn} ${ui.link}`} onClick={() => onJump(l.entryId)}>Open record</button> : null}
        </DialogEntry>
      )) : <div className={ui.rounded}>Nothing sent yet.</div>}
    </HallDialog>
  );
}

export function EditDialog({ title, initial, saveLabel, onSave, onClose }: { title: string; initial: string; saveLabel: string; onSave: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(initial);
  return (
    <HallDialog title={title} onClose={onClose}>
      <textarea className={css.editor} aria-label="Write your response" rows={8} value={text} autoFocus onChange={(ev) => setText(ev.target.value)} />
      <div className={ui.between}>
        <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onClose}>Cancel</button>
        <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={() => onSave(text)}>{saveLabel}</button>
      </div>
    </HallDialog>
  );
}

/** The Hall's keys as the keymap binds them, less any the open matter has not wired. */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const [view] = useState(liveKeys); // read once, before this dialog takes the keys
  const rows = shortcutsFor(view, { has: view.has }).flatMap((g) => g.rows);
  return (
    <HallDialog title="Keyboard shortcuts" onClose={onClose}>
      {rows.map((r) => <div key={r.label} className={css.shortcut}><kbd>{r.keys.join(' / ')}</kbd>{r.label}</div>)}
    </HallDialog>
  );
}
